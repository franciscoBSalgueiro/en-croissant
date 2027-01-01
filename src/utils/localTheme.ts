// Optional assets stay outside version control. A clean checkout uses upstream defaults.
const styles = import.meta.glob<string>("../local-neo/*.css", {
    eager: true,
    query: "?raw",
    import: "default",
});
const sounds = import.meta.glob<string>("../local-neo/*.wav", {
    eager: true,
    query: "?url",
    import: "default",
});

export const neoStyle = styles["../local-neo/neo.css"];
export const neoSound = (name: string) => sounds[`../local-neo/${name}.wav`];
export const hasNeoSound = Boolean(neoSound("self"));
