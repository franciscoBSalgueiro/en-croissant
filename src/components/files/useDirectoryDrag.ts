import { useCallback, useMemo, useRef, useState } from "react";

export type FolderRefs = Map<string, HTMLDivElement>;

export function useDirectoryDrag(documentDir: string) {
    const [draggingPath, setDraggingPath] = useState<string | null>(null);
    const [hoverPath, setHoverPath] = useState<string | null>(null);
    const folderRefs = useRef<FolderRefs>(new Map());
    const dropzoneRef = useRef<HTMLDivElement>(null);

    const registerFolder = useCallback((path: string, ref: HTMLDivElement | null) => {
        if (ref) {
            folderRefs.current.set(path, ref);
        } else {
            folderRefs.current.delete(path);
        }
    }, []);

    const checkHover = useCallback(
        (clientX: number, clientY: number) => {
            const hovered = mostSpecificFolder(folderRefs.current, clientX, clientY);
            if (hovered) {
                setHoverPath(hovered);
                return;
            }
            setHoverPath(containsPoint(dropzoneRef.current, clientX, clientY) ? documentDir : null);
        },
        [documentDir],
    );

    const dragContextValue = useMemo(
        () => ({
            draggingPath,
            setDraggingPath,
            hoverPath,
            setHoverPath,
            registerFolder,
            checkHover,
            documentDir,
        }),
        [draggingPath, hoverPath, registerFolder, checkHover, documentDir],
    );

    return { dragContextValue, dropzoneRef };
}

/**
 * Child folders can sit inside their parent's box, so pick the smallest matching rect:
 * that is the folder the pointer is actually over.
 */
function mostSpecificFolder(refs: FolderRefs, clientX: number, clientY: number) {
    let hovered: string | null = null;
    let minArea = Infinity;

    for (const [path, ref] of refs.entries()) {
        const rect = ref.getBoundingClientRect();
        if (!containsPoint(ref, clientX, clientY)) continue;
        const area = rect.width * rect.height;
        if (area < minArea) {
            minArea = area;
            hovered = path;
        }
    }

    return hovered;
}

function containsPoint(element: HTMLElement | null, clientX: number, clientY: number) {
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    return (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
    );
}
