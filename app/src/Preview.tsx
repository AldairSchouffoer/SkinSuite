// A screen with its wallpaper and widgets, drawn by the same code as the desktop.
import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { LiveData, Screen, Widget } from "./api";
import { hearWhenSeen } from "./live";
import { Stage } from "./widgets/stage.js";
import { readWall } from "./widgets/wall";

const newStage = (edit: boolean) => {
  const root = Object.assign(document.createElement("div"), { className: "stage", inert: !edit });
  return { root, stage: new Stage(root, { width: 1920, height: 1080, edit }) };
};

/** The one you edit. It draws itself outside React. */
export const editor = newStage(true);

// One for each screen on the Home page, kept because a stage never stops its clock.
const small = new Map<number, ReturnType<typeof newStage>>();
let latest: LiveData | null = null;

function smallStage(index: number) {
  let it = small.get(index);
  if (!it) {
    small.set(index, (it = newStage(false)));
    if (latest) it.stage.setData(latest);
  }
  return it;
}

// Visualizers also move in the editor.
void listen<number[]>("sound", (e) => editor.stage.hear(e.payload), {
  target: getCurrentWebviewWindow().label,
});
setInterval(() => hearWhenSeen(editor.root.isConnected ? editor.root : new DocumentFragment()), 500);

/** What widgets showed last. */
export const liveData = (): LiveData => latest ?? { settings: {}, icons: {} };

export function drawAll(data: LiveData) {
  latest = data;
  editor.stage.setData(data);
  for (const { stage } of small.values()) stage.setData(data);
}

/** Fills its box with one screen, at the shape of that screen. */
function Picture(props: {
  screen: Screen;
  image: string | null;
  part?: CSSProperties;
  /** Sharper than the picture, when the wallpaper is a video. */
  video?: string | null;
  filter?: string;
  on: ReturnType<typeof newStage>;
  children?: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const { screen, image, on } = props;

  useEffect(() => {
    const fit = () => {
      const zoom = frame.current!.clientWidth / screen.width;
      if (zoom) on.stage.resize(screen.width, screen.height, zoom);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, [on, screen.width, screen.height]);

  useEffect(() => host.current!.replaceChildren(on.root), [on]);

  useEffect(() => {
    let current = true;
    void readWall(image).then((wall) => {
      if (!current) return;
      on.stage.setWall(wall);
      // Also for the Tint button beside the editor.
      if (on === editor) document.body.style.setProperty("--tint", wall?.tint ?? null);
    });
    return () => void (current = false);
  }, [on, image]);

  // The one before stays under the new picture while that fades in.
  const [pictures, setPictures] = useState([image]);
  if (pictures.at(-1) !== image) setPictures([pictures.at(-1)!, image]);

  return (
    <div
      className="screen"
      ref={frame}
      style={{
        aspectRatio: `${screen.width} / ${screen.height}`,
        viewTransitionName: `screen-${screen.index}`,
      }}
    >
      {pictures.map(
        (p) => p && <img key={p} alt="" style={{ ...props.part, filter: props.filter }} src={convertFileSrc(p)} />,
      )}
      {props.video && (
        <video
          key={props.video}
          muted
          loop
          autoPlay
          style={{ ...props.part, filter: props.filter }}
          src={convertFileSrc(props.video)}
        />
      )}
      <div ref={host} />
      {props.children}
    </div>
  );
}

export function EditorPreview(props: {
  screen: Screen;
  /** Which part of the picture is on this screen, when it goes across all. */
  part?: CSSProperties;
  image: string | null;
  video: string | null;
  filter?: string;
  title: string;
  /** The widget that is selected. */
  editing?: string;
  note: ReactNode;
  hint: boolean;
}) {
  const { width, height } = props.screen;
  return (
    <div id="work">
      <div id="now">
        <b>{props.editing ? `Editing ${props.editing}` : props.title}</b>
        <p role="status">{props.note}</p>
      </div>
      <div id="fit">
        {/* As large as fits in both directions. */}
        <div style={{ width: `min(100cqw, 100cqh * ${width / height})` }}>
          <Picture
            screen={props.screen}
            image={props.image}
            video={props.video}
            part={props.part}
            filter={props.filter}
            on={editor}
          >
            {props.hint && <p id="hint">Click a widget on the right to place it here</p>}
          </Picture>
        </div>
      </div>
    </div>
  );
}

export function SmallPreview(props: { screen: Screen; part?: CSSProperties; image: string | null; widgets: Widget[] }) {
  const on = smallStage(props.screen.index);
  useEffect(() => on.stage.set(structuredClone(props.widgets)), [on, props.widgets]);
  return <Picture screen={props.screen} image={props.image} part={props.part} on={on} />;
}
