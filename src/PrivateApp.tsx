import React from "react";
import type { Session } from "@supabase/supabase-js";
import { addBook, loadBooks, supabase, type ReaderBook } from "./supabase";
import { listDrafts, removeDraft, saveDraft, type Draft } from "./drafts";
import { speechAvailable, startDictation } from "./speech";

export function PrivateApp() {
  const [session, setSession] = React.useState<Session | null>(null);
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const client = supabase!;
    void client.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = client.auth.onAuthStateChange((_event, next) =>
      setSession(next),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  if (!ready)
    return (
      <main className="private-app" role="status">
        Opening your library…
      </main>
    );
  return session ? <Reader session={session} /> : <Auth />;
}

function Auth() {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [message, setMessage] = React.useState("");
  async function submit(mode: "in" | "up") {
    const result =
      mode === "in"
        ? await supabase!.auth.signInWithPassword({ email, password })
        : await supabase!.auth.signUp({ email, password });
    setMessage(
      result.error?.message ??
        (mode === "up" ? "Check your email to confirm your account." : ""),
    );
  }
  async function google() {
    const { error } = await supabase!.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) setMessage(error.message);
  }
  return (
    <main className="private-app">
      <span className="eyebrow">MARGINALIA</span>
      <h1>Your reading life.</h1>
      <p>Sign in to keep your private journal.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit("in");
        }}
      >
        <label>
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="primary">Sign in</button>
        <button type="button" onClick={() => void submit("up")}>
          Create account
        </button>
      </form>
      <button onClick={() => void google()}>Continue with Google</button>
      {message && <p role="status">{message}</p>}
    </main>
  );
}

function Reader({ session }: { session: Session }) {
  const [books, setBooks] = React.useState<ReaderBook[]>([]);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [entries, setEntries] = React.useState<
    { id: string; user_note: string; page_ref: string | null }[]
  >([]);
  const [title, setTitle] = React.useState("");
  const [author, setAuthor] = React.useState("");
  const [translator, setTranslator] = React.useState("");
  const [edition, setEdition] = React.useState("");
  const [note, setNote] = React.useState("");
  const [page, setPage] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [pending, setPending] = React.useState<Draft[]>([]);
  const [syncing, setSyncing] = React.useState(false);
  const syncInFlight = React.useRef(false);
  const stopSpeech = React.useRef<(() => void) | null>(null);
  const [dictating, setDictating] = React.useState(false);
  React.useEffect(() => () => stopSpeech.current?.(), []);
  function toggleDictation() {
    if (stopSpeech.current) {
      stopSpeech.current();
      stopSpeech.current = null;
      setDictating(false);
      return;
    }
    try {
      stopSpeech.current = startDictation(
        (text) =>
          setNote(
            (current) =>
              `${current}${current && !/\s$/.test(current) ? " " : ""}${text}`,
          ),
        () => {
          stopSpeech.current = null;
          setDictating(false);
        },
        (reason) => setError(reason),
      );
      setDictating(true);
      setError("");
    } catch (caught) {
      setError(String(caught));
    }
  }
  React.useEffect(() => {
    let active = true;
    void loadBooks()
      .then((data) => {
        if (active) setBooks(data);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [session.user.id]);
  React.useEffect(() => {
    if (!selected) return;
    let active = true;
    void supabase!
      .from("entries")
      .select("id,user_note,page_ref")
      .eq("book_id", selected)
      .order("created_at", { ascending: false })
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) setError(queryError.message);
        else setEntries(data ?? []);
      });
    return () => {
      active = false;
    };
  }, [selected]);
  React.useEffect(() => {
    let active = true;
    void listDrafts(session.user.id)
      .then((data) => {
        if (active) setPending(data);
      })
      .catch((e) => {
        if (active) setError(`Local drafts unavailable: ${String(e)}`);
      });
    return () => {
      active = false;
    };
  }, [session.user.id]);
  async function syncPending() {
    if (!navigator.onLine || syncInFlight.current) return;
    syncInFlight.current = true;
    setSyncing(true);
    try {
      const drafts = await listDrafts(session.user.id);
      for (const draft of drafts) {
        const payload = {
          owner_id: draft.ownerId,
          book_id: draft.bookId,
          client_id: draft.clientId,
          type: "post",
          user_note: draft.note,
          page_ref: draft.pageRef,
        };
        const { data, error: insertError } = await supabase!
          .from("entries")
          .insert(payload)
          .select("id,user_note,page_ref")
          .single();
        if (insertError && insertError.code !== "23505") throw insertError;
        let acknowledged = data;
        if (insertError?.code === "23505") {
          const result = await supabase!
            .from("entries")
            .select("id,user_note,page_ref")
            .eq("client_id", draft.clientId)
            .single();
          if (result.error) throw result.error;
          acknowledged = result.data;
        }
        await removeDraft(draft.clientId);
        if (acknowledged && selected === draft.bookId)
          setEntries((current) =>
            current.some((e) => e.id === acknowledged.id)
              ? current
              : [acknowledged, ...current],
          );
      }
      setPending(await listDrafts(session.user.id));
      setError("");
    } catch (caught) {
      setError(`Draft kept on this device. Sync failed: ${String(caught)}`);
    } finally {
      setSyncing(false);
      syncInFlight.current = false;
    }
  }
  React.useEffect(() => {
    const listener = () => {
      void syncPending();
    };
    window.addEventListener("online", listener);
    return () => window.removeEventListener("online", listener);
  });
  React.useEffect(() => {
    if (pending.length && navigator.onLine) void syncPending();
  }, [pending.length, session.user.id]);
  async function createBook(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const book = await addBook(session.user.id, {
        title,
        author,
        translator,
        edition,
      });
      setBooks((current) => [book, ...current]);
      setTitle("");
      setAuthor("");
      setTranslator("");
      setEdition("");
      setSelected(book.id);
    } catch (caught) {
      setError(String(caught));
    } finally {
      setBusy(false);
    }
  }
  async function createPost(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !note.trim()) return;
    const originalNote = note;
    const originalPage = page;
    setBusy(true);
    setError("");
    try {
      const draft: Draft = {
        clientId: crypto.randomUUID(),
        ownerId: session.user.id,
        bookId: selected,
        note: note.trim(),
        pageRef: page.trim() || null,
        createdAt: new Date().toISOString(),
      };
      await saveDraft(draft);
      setPending((current) => [...current, draft]);
      setNote("");
      setPage("");
      if (navigator.onLine) await syncPending();
    } catch (caught) {
      setNote(originalNote);
      setPage(originalPage);
      setError(
        `Could not save locally; your text is still here. ${String(caught)}`,
      );
    }
    setBusy(false);
  }
  return (
    <main className="private-app">
      <header>
        <a className="brand" href="/">
          m<span>arginalia</span>
        </a>
        <button onClick={() => void supabase!.auth.signOut()}>Sign out</button>
      </header>
      <span className="eyebrow">YOUR PRIVATE COLLECTION</span>
      <h1>
        {selected
          ? books.find((b) => b.id === selected)?.title
          : "Your library."}
      </h1>
      {error && <p role="alert">{error}</p>}
      {selected ? (
        <>
          <button onClick={() => setSelected(null)}>← All books</button>
          {pending.length > 0 && (
            <p role="status">
              {pending.length} draft{pending.length === 1 ? "" : "s"} saved on
              this device, awaiting sync.{" "}
              <button
                disabled={syncing || !navigator.onLine}
                onClick={() => void syncPending()}
              >
                {syncing ? "Syncing…" : "Sync now"}
              </button>
            </p>
          )}
          <form onSubmit={createPost}>
            <h2>New post</h2>
            <label>
              Your thought
              <textarea
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={toggleDictation}
              disabled={!speechAvailable()}
              aria-pressed={dictating}
            >
              {dictating ? "Stop dictation" : "Dictate a note"}
            </button>
            <p className="input-hint">
              {speechAvailable()
                ? "Review and edit the transcript before saving. Your browser may process speech online."
                : "Dictation is unavailable in this browser; type your note."}
            </p>
            <label>
              Page or chapter
              <input value={page} onChange={(e) => setPage(e.target.value)} />
            </label>
            <button className="primary" disabled={busy}>
              Save to journal
            </button>
          </form>
          <section aria-label="Journal entries">
            {entries.map((entry) => (
              <article className="entry" key={entry.id}>
                <span className="eyebrow">{entry.page_ref || "UNPLACED"}</span>
                <p>{entry.user_note}</p>
              </article>
            ))}
          </section>
        </>
      ) : (
        <>
          <form onSubmit={createBook}>
            <h2>Add a book</h2>
            <label>
              Title
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Author
              <input
                required
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
              />
            </label>
            <label>
              Translator (optional)
              <input
                value={translator}
                onChange={(e) => setTranslator(e.target.value)}
              />
            </label>
            <label>
              Edition (optional)
              <input
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
              />
            </label>
            <button className="primary" disabled={busy}>
              Add book
            </button>
          </form>
          <section className="reader-books">
            {books.map((book) => (
              <button key={book.id} onClick={() => setSelected(book.id)}>
                <h2>{book.title}</h2>
                <p>{book.author}</p>
              </button>
            ))}
          </section>
          {!books.length && (
            <p>Your library is empty. Add the book you’re reading to begin.</p>
          )}
        </>
      )}
    </main>
  );
}
