// Project metadata and rendered pages remain transactional in IndexedDB.
// OPFS is optional. Each project has its own immutable file and delete boundary.
type Reference = {
  opfs: string;
  size: number;
  type: string;
  name: string;
  modified: number;
};
async function directory() {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(
    "agentreach-v1",
    { create: true },
  );
}
export async function persistFile(
  id: string,
  file: File,
): Promise<Reference | File> {
  if (file.size < 1024 * 1024 || !navigator.storage?.getDirectory) return file;
  try {
    const h = await (await directory()).getFileHandle(id, { create: true });
    const stream = await h.createWritable();
    try {
      await stream.write(file);
      await stream.close();
    } catch (e) {
      await stream.abort().catch(() => {});
      throw e;
    }
    return {
      opfs: id,
      size: file.size,
      type: file.type,
      name: file.name,
      modified: file.lastModified,
    };
  } catch {
    await release(id).catch(() => {});
    return file;
  }
}
export async function original(id: string, ref: Reference | File) {
  if (ref instanceof File) return ref;
  if (ref.opfs !== id) throw Error("File reference mismatch");
  const file = await (await (await directory()).getFileHandle(id)).getFile();
  if (file.size !== ref.size) throw Error("Incomplete original");
  return new File([file], ref.name, {
    type: ref.type,
    lastModified: ref.modified,
  });
}
export async function release(id?: string) {
  if (!navigator.storage?.getDirectory) return;
  try {
    if (id) await (await directory()).removeEntry(id);
    else
      await (
        await navigator.storage.getDirectory()
      ).removeEntry("agentreach-v1", { recursive: true });
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "NotFoundError")) throw e;
  }
}
