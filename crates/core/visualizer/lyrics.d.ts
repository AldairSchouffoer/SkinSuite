/** When it starts, when its last word starts if that is known, and the words. In seconds. */
export type LyricLine = [start: number, last: number | null, words: string];
export function findLyrics(song: { title: string; artist: string; album: string; duration: number }): Promise<LyricLine[]>;
export function sungLine(lines: LyricLine[], at: number): number;
