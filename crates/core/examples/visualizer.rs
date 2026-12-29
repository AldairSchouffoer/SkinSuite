//! Writes the visualizer wallpapers to a folder, to look at them in a browser.
fn main() -> std::io::Result<()> {
    let folder = std::env::args().nth(1).expect("the folder to write to");
    widgetengine_core::visualizer::write(folder.as_ref()).map(|_| ())
}
