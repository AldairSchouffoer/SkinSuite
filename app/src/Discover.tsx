// Finding wallpapers other people made. Results can't be shown here yet, because searching the
// Workshop from the app needs a Steam key, so a search opens in Steam.
import { useState } from "react";
import { api } from "./api";

const MOODS = ["Nature", "Space", "City", "Cozy", "Minimal"];

export function Discover(props: { onHome: () => void; onError: (text: string) => void }) {
  const [text, setText] = useState("");
  const open = (search: string) =>
    void api.openWorkshop(search.trim()).catch((e) => props.onError(String(e)));
  return (
    <div id="discover">
      <header>
        <button onClick={props.onHome}>Home</button>
        <h1>Discover</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            open(text);
          }}
        >
          <input
            type="search"
            aria-label="Search the Workshop"
            placeholder="Search by name"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="primary">Search in Steam</button>
        </form>
        <div className="kinds" role="group" aria-label="What to look for">
          <button aria-pressed="true">Wallpapers</button>
          <button disabled>Widgets, later</button>
        </div>
      </header>
      <h2>Or start with a mood</h2>
      <div className="moods">
        {MOODS.map((mood) => (
          <button key={mood} onClick={() => open(mood)}>
            {mood}
          </button>
        ))}
      </div>
      <p className="note-line">
        Searches open the Wallpaper Engine Workshop in Steam. Subscribe to a wallpaper there and it
        shows up in the editor once Steam has downloaded it.
      </p>
    </div>
  );
}
