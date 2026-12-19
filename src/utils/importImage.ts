import { resolve, tempDir } from "@tauri-apps/api/path";
import { remove, writeFile } from "@tauri-apps/plugin-fs";
import { commands } from "@/bindings";

export async function importImage(source: string | File): Promise<string> {
    if (typeof source === "string") {
        const result = await commands.recognizeChessImage(source);
        if (result.status === "error") throw new Error(result.error);
        return `${result.data} w - - 0 1`;
    }

    const path = await resolve(await tempDir(), `board-${crypto.randomUUID()}.img`);
    const bytes = new Uint8Array(await source.arrayBuffer());
    await writeFile(path, bytes, { createNew: true });
    try {
        return await importImage(path);
    } finally {
        await remove(path);
    }
}
