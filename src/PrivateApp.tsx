import React from "react";
import type { Session } from "@supabase/supabase-js";
import { addBook, loadBooks, supabase, type ReaderBook } from "./supabase";
import { listDrafts, removeDraft, saveDraft, type Draft } from "./drafts";
import { speechAvailable, startDictation } from "./speech";
import { mediaPath, prepareMedia } from "./media";
import type { DraftMedia } from "./drafts";

function EntryMedia({ paths }: { paths: string[] }) {
  const [urls, setUrls] = React.useState<{ path: string; url: string }[]>([]);
  React.useEffect(() => {
    let active = true;
    void Promise.all(
      paths.map(async (path) => {
        const result = await supabase!.storage
          .from("post-media")
          .createSignedUrl(path, 60 * 15);
        return result.data?.signedUrl
          ? { path, url: result.data.signedUrl }
          : null;
      }),
    ).then((items) => {
      if (active)
        setUrls(
          items.filter(
            (item): item is { path: string; url: string } => item !== null,
          ),
        );
    });
    return () => {
      active = false;
    };
  }, [paths.join("|")]);
  return (
    <div className="entry-media">
      {urls.map((item) =>
        /\.(jpg|png|webp)$/.test(item.path) ? (
          <img
            key={item.path}
            src={item.url}
            alt="Reader's attached photo"
            loading="lazy"
          />
        ) : (
          <audio
            key={item.path}
            src={item.url}
            controls
            preload="none"
            aria-label="Reader's voice note"
          />
        ),
      )}
    </div>
  );
}

export function PrivateApp() {
  const [session, setSession] = React.useState<Session | null>(null);
  const [ready, setReady] = React.useState(false);
  const [startupError, setStartupError] = React.useState("");
  React.useEffect(() => {
    const client = supabase!;
    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) setStartupError(error.message);
        setSession(data.session);
      })
      .catch((error: unknown) => setStartupError(String(error)))
      .finally(() => setReady(true));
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
  return session ? (
    <Reader key={session.user.id} session={session} />
  ) : (
    <Auth initialError={startupError} />
  );
}

function Auth({ initialError }: { initialError: string }) {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [message, setMessage] = React.useState(initialError);
  const [busy, setBusy] = React.useState(false);
  async function submit(mode: "in" | "up") {
    setBusy(true);
    setMessage("");
    try {
      const result =
        mode === "in"
          ? await supabase!.auth.signInWithPassword({ email, password })
          : await supabase!.auth.signUp({ email, password });
      setMessage(
        result.error?.message ??
          (mode === "up" ? "Check your email to confirm your account." : ""),
      );
    } catch (error) {
      setMessage(`Sign-in service unavailable. Please retry. ${String(error)}`);
    } finally {
      setBusy(false);
    }
  }
  async function google() {
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase!.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (error) setMessage(error.message);
    } catch (error) {
      setMessage(`Google sign-in unavailable. Please retry. ${String(error)}`);
    } finally {
      setBusy(false);
    }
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
        <button className="primary" disabled={busy}>
          {busy ? "Please wait…" : "Sign in"}
        </button>
        <button type="button" disabled={busy} onClick={() => void submit("up")}>
          Create account
        </button>
      </form>
      <button disabled={busy} onClick={() => void google()}>
        Continue with Google
      </button>
      {message && <p role="status">{message}</p>}
    </main>
  );
}

function Reader({ session }: { session: Session }) {
  const [books, setBooks] = React.useState<ReaderBook[]>([]);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [entries, setEntries] = React.useState<
    {
      id: string;
      user_note: string;
      page_ref: string | null;
      media_refs?: string[];
    }[]
  >([]);
  const [title, setTitle] = React.useState("");
  const [author, setAuthor] = React.useState("");
  const [translator, setTranslator] = React.useState("");
  const [edition, setEdition] = React.useState("");
  const [note, setNote] = React.useState("");
  const [page, setPage] = React.useState("");
  const [media, setMedia] = React.useState<DraftMedia[]>([]);
  const [recording, setRecording] = React.useState(false);
  const recorder = React.useRef<MediaRecorder | null>(null);
  const audioStream = React.useRef<MediaStream | null>(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [displayName, setDisplayName] = React.useState("");
  const [profileSaved, setProfileSaved] = React.useState(false);
  const [profileLoaded, setProfileLoaded] = React.useState(false);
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
    let active = true;
    void supabase!
      .from("profiles")
      .select("display_name")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(({ data, error: profileError }) => {
        if (!active) return;
        if (profileError) setError(profileError.message);
        else if (data?.display_name) {
          setDisplayName(data.display_name);
          setProfileSaved(true);
        }
        setProfileLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [session.user.id]);
  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    const { error: profileError } = await supabase!
      .from("profiles")
      .upsert(
        { id: session.user.id, display_name: displayName.trim() },
        { onConflict: "id" },
      );
    if (profileError) setError(profileError.message);
    else {
      setProfileSaved(true);
      setError("");
    }
  }
  React.useEffect(() => {
    if (!selected) return;
    let active = true;
    void supabase!
      .from("entries")
      .select("id,user_note,page_ref,media_refs")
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
        const paths: string[] = [];
        for (const attachment of draft.media ?? []) {
          const path = mediaPath(draft.ownerId, draft.clientId, attachment);
          const uploaded = await supabase!.storage
            .from("post-media")
            .upload(path, attachment.blob, {
              upsert: true,
              contentType: attachment.mime,
            });
          if (uploaded.error) throw uploaded.error;
          paths.push(path);
        }
        const payload = {
          owner_id: draft.ownerId,
          book_id: draft.bookId,
          client_id: draft.clientId,
          type: "post",
          user_note: draft.note,
          page_ref: draft.pageRef,
          media_refs: paths,
        };
        const { data, error: insertError } = await supabase!
          .from("entries")
          .insert(payload)
          .select("id,user_note,page_ref,media_refs")
          .single();
        if (insertError && insertError.code !== "23505") throw insertError;
        let acknowledged = data;
        if (insertError?.code === "23505") {
          const result = await supabase!
            .from("entries")
            .select("id,user_note,page_ref,media_refs")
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
    if (!selected || (!note.trim() && !media.length)) return;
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
        media,
      };
      await saveDraft(draft);
      setPending((current) => [...current, draft]);
      setNote("");
      setPage("");
      setMedia([]);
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
  function addPhoto(file: File | undefined) {
    if (!file) return;
    try {
      setMedia((current) => [
        ...current,
        prepareMedia(file, "photo", file.name),
      ]);
      setError("");
    } catch (caught) {
      setError(String(caught));
    }
  }
  async function toggleRecording() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError(
        "Audio recording is unavailable in this browser. You can type your note.",
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStream.current = stream;
      const chunks: BlobPart[] = [];
      const recorderInstance = new MediaRecorder(stream);
      recorder.current = recorderInstance;
      recorderInstance.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorderInstance.onerror = () =>
        setError("Audio recording stopped. Please try again.");
      recorderInstance.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        audioStream.current = null;
        recorder.current = null;
        setRecording(false);
        try {
          const blob = new Blob(chunks, {
            type: recorderInstance.mimeType || "audio/webm",
          });
          setMedia((current) => [
            ...current,
            prepareMedia(blob, "audio", "voice-note"),
          ]);
        } catch (caught) {
          setError(String(caught));
        }
      };
      recorderInstance.start();
      setRecording(true);
      setError("");
    } catch (caught) {
      setError(`Microphone access failed: ${String(caught)}`);
    }
  }
  React.useEffect(
    () => () => {
      if (recorder.current?.state === "recording") recorder.current.stop();
      audioStream.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );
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
      {!profileLoaded ? (
        <p role="status">Opening your library…</p>
      ) : !profileSaved ? (
        <form onSubmit={saveProfile}>
          <h2>What should we call you?</h2>
          <label>
            Your name
            <input
              required
              maxLength={80}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </label>
          <button className="primary">Continue to your library</button>
        </form>
      ) : selected ? (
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
              Attach a photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={(event) => {
                  addPhoto(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => void toggleRecording()}
              aria-pressed={recording}
            >
              {recording ? "Stop voice recording" : "Record a voice note"}
            </button>
            {media.length > 0 && (
              <ul aria-label="Attached media">
                {media.map((item) => (
                  <li key={item.id}>
                    {item.kind === "photo" ? "Photo" : "Voice note"}:{" "}
                    {item.name}{" "}
                    <button
                      type="button"
                      onClick={() =>
                        setMedia((current) =>
                          current.filter((x) => x.id !== item.id),
                        )
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="input-hint">
              Voice recordings are kept with the post. You can edit or type the
              transcript above; automatic fallback transcription comes with the
              assisted-reading phase.
            </p>
            <label>
              Page or chapter
              <input value={page} onChange={(e) => setPage(e.target.value)} />
            </label>
            <button
              className="primary"
              disabled={busy || recording || (!note.trim() && !media.length)}
            >
              Save to journal
            </button>
          </form>
          <section aria-label="Journal entries">
            {entries.map((entry) => (
              <article className="entry" key={entry.id}>
                <span className="eyebrow">{entry.page_ref || "UNPLACED"}</span>
                <p>{entry.user_note}</p>
                {!!entry.media_refs?.length && (
                  <EntryMedia paths={entry.media_refs} />
                )}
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
