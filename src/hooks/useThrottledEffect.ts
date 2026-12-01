import type React from "react";
import { useEffect } from "react";

export const useThrottledEffect = (
    callback: () => void,
    delay: number,
    deps: React.DependencyList,
) => {
    useEffect(() => {
        const handler = setTimeout(() => callback(), delay);

        return () => clearTimeout(handler);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [...(deps || []), delay]);
};
