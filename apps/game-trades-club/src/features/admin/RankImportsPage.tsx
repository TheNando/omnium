import { useState } from "preact/hooks";
import {
  MAX_RANKS_CSV_BYTES,
  RANK_IMPORT_STALE_MS,
  type RankImport,
  type RankImportStatus,
} from "@omnium/schemas";
import { useMe, useRankImport, useRankImports, useUploadRanksCsv } from "@omnium/query";
import { errorMessage } from "../../lib/format";
import { NotFoundPage } from "../NotFoundPage";

/** Admin page: upload a BoardGameGeek ranks CSV and watch the import. */
export function RankImportsPage() {
  const { data: me, isPending } = useMe();
  // Non-admins see the 404 page, like AdminPage.
  if (isPending || !me?.isAdmin) return <NotFoundPage />;
  return <RankImportsConsole />;
}

const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const formatTime = (value: string | null) => (value ? new Date(value).toLocaleString() : "—");

type DisplayStatus = RankImportStatus | "stalled";

function displayStatus(item: RankImport): DisplayStatus {
  if (item.status !== "running") return item.status;
  const started = new Date(item.startedAt ?? item.$updatedAt).getTime();
  return Date.now() - started > RANK_IMPORT_STALE_MS ? "stalled" : "running";
}

const BADGE_CLASS: Record<DisplayStatus, string> = {
  pending: "badge-ghost",
  running: "badge-info",
  succeeded: "badge-success",
  failed: "badge-error",
  stalled: "badge-warning",
};

function RankImportsConsole() {
  const importsQuery = useRankImports();
  const upload = useUploadRanksCsv();
  // The import starts asynchronously; poll its row by id until it settles.
  const [trackedId, setTrackedId] = useState<string | null>(null);
  useRankImport(trackedId);
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  const pickFile = (event: Event) => {
    setFormError("");
    setFormSuccess("");
    const picked = (event.currentTarget as HTMLInputElement).files?.[0] ?? null;
    if (picked && !picked.name.toLowerCase().endsWith(".csv")) {
      setFormError("Choose a .csv file.");
      setFile(null);
      return;
    }
    if (picked && picked.size > MAX_RANKS_CSV_BYTES) {
      setFormError(`The file is larger than ${formatBytes(MAX_RANKS_CSV_BYTES)}.`);
      setFile(null);
      return;
    }
    setFile(picked);
  };

  const submit = async (event: Event) => {
    event.preventDefault();
    if (!file) return;
    setFormError("");
    setFormSuccess("");
    try {
      setTrackedId(await upload.mutateAsync(file));
      setFormSuccess("Upload complete. The import is running.");
      setFile(null);
      (event.currentTarget as HTMLFormElement).reset();
    } catch (error) {
      setFormError(errorMessage(error, "Unable to upload the file."));
    }
  };

  const imports = importsQuery.data ?? [];
  // Mirrors the Function's concurrency check; the Function still rejects races.
  const activeImport = imports.find(
    (item) =>
      (item.status === "pending" || item.status === "running") &&
      Date.now() - new Date(item.startedAt ?? item.$updatedAt).getTime() <= RANK_IMPORT_STALE_MS,
  );
  const blocked = upload.isPending || activeImport !== undefined;

  return (
    <div class="min-h-screen bg-base-100 text-base-content">
      <section class="relative overflow-hidden border-b border-base-300 bg-base-200 bg-paper">
        <div class="absolute inset-0 bg-dotgrid opacity-[0.25] pointer-events-none" />
        <div class="relative z-10 max-w-4xl mx-auto px-4 md:px-8 pt-12 pb-8">
          <p class="text-xs uppercase tracking-[0.22em] text-primary/80 font-semibold">Admin</p>
          <h1 class="font-display text-4xl md:text-5xl font-medium mt-2 leading-tight">
            Game ranks
          </h1>
          <p class="mt-3 text-base-content/70 max-w-xl">
            Upload the BoardGameGeek ranks CSV export to refresh game names, years and ratings.
          </p>
        </div>
      </section>

      <section class="max-w-4xl mx-auto px-4 md:px-8 py-10 flex flex-col gap-10">
        <form
          class="rounded-2xl border border-base-300 bg-base-100 shadow-sm p-6 md:p-7 flex flex-col gap-4"
          onSubmit={submit}
        >
          <h2 class="font-display text-2xl">Upload CSV</h2>
          <input
            type="file"
            accept=".csv,text/csv"
            class="file-input file-input-bordered rounded-xl w-full"
            disabled={blocked}
            onChange={pickFile}
          />
          {activeImport && !upload.isPending ? (
            <div class="alert alert-info rounded-xl">
              <span>
                {activeImport.fileName} is being imported. You can upload another file once it
                finishes.
              </span>
            </div>
          ) : null}
          <p class="text-xs text-base-content/55">
            Up to {formatBytes(MAX_RANKS_CSV_BYTES)}. The whole file is checked before any game is
            updated. The file is deleted once the import finishes.
          </p>
          {upload.progress !== null ? (
            <progress
              class="progress progress-primary w-full"
              value={Math.round(upload.progress * 100)}
              max={100}
            />
          ) : null}
          {formError ? (
            <div class="alert alert-error rounded-xl">
              <span>{formError}</span>
            </div>
          ) : null}
          {formSuccess ? (
            <div class="alert alert-success rounded-xl">
              <span>{formSuccess}</span>
            </div>
          ) : null}
          <div class="flex justify-end pt-2 border-t border-base-300">
            <button type="submit" class="btn btn-primary rounded-xl" disabled={!file || blocked}>
              {upload.isPending ? "Uploading..." : "Upload and import"}
            </button>
          </div>
        </form>

        <div class="flex flex-col gap-4">
          <h2 class="font-display text-2xl">Recent imports</h2>
          {importsQuery.isPending ? (
            <div class="rounded-2xl border border-base-300 bg-base-200/60 p-4 text-base-content/75">
              Loading imports...
            </div>
          ) : importsQuery.isError ? (
            <div class="alert alert-error rounded-xl">
              <span>Unable to load imports.</span>
            </div>
          ) : imports.length === 0 ? (
            <div class="rounded-2xl border border-base-300 bg-base-200/60 p-6 text-base-content/65">
              No imports yet.
            </div>
          ) : (
            <div class="overflow-x-auto rounded-2xl border border-base-300">
              <table class="table table-sm">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Status</th>
                    <th>Games</th>
                    <th>Listings</th>
                    <th>Started</th>
                    <th>Finished</th>
                  </tr>
                </thead>
                <tbody>
                  {imports.map((item) => (
                    <RankImportRow key={item.$id} item={item} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function RankImportRow({ item }: { item: RankImport }) {
  const status = displayStatus(item);
  return (
    <>
      <tr>
        <td>
          <div class="font-medium break-all">{item.fileName}</div>
          <div class="text-xs text-base-content/55">{formatBytes(item.fileSize)}</div>
        </td>
        <td>
          <span class={`badge ${BADGE_CLASS[status]}`}>{status}</span>
        </td>
        <td>
          {item.rowsUpserted ?? "—"}
          {item.rowsTotal !== null ? ` / ${item.rowsTotal}` : ""}
        </td>
        <td>{item.listingsRefreshed ?? "—"}</td>
        <td class="whitespace-nowrap">{formatTime(item.startedAt ?? item.$createdAt)}</td>
        <td class="whitespace-nowrap">{formatTime(item.finishedAt)}</td>
      </tr>
      {item.error ? (
        <tr>
          <td colSpan={6} class="text-error text-xs whitespace-pre-wrap font-mono">
            {item.error}
          </td>
        </tr>
      ) : null}
    </>
  );
}
