//! `thunderctl`: script ThunderSkin from a terminal.

use std::process::ExitCode;

use thunderskin_core::{Engine, Error, Outcome, Result, Selection};

const USAGE: &str = "\
Usage:
  thunderctl status
  thunderctl list <tool> [search]
  thunderctl set <tool>=<item> [<tool>=<item> ...]
  thunderctl apply <profile name>
  thunderctl undo
  thunderctl restore-original

Tools: wallpaper-engine, rainmeter";

fn report(outcomes: Vec<Outcome>) -> bool {
    for o in &outcomes {
        match &o.error {
            None => println!("ok      {}", o.tool),
            Some(e) => println!("FAILED  {}: {e}", o.tool),
        }
    }
    outcomes.iter().all(|o| o.error.is_none())
}

fn run(args: &[&str]) -> Result<bool> {
    let engine = Engine::open_default()?;
    match args {
        ["status"] => {
            let state = engine.state()?;
            for t in state.tools {
                println!("{} (installed: {}, running: {})", t.name, t.installed, t.running);
                t.active.iter().for_each(|a| println!("  active: {a}"));
                t.error.iter().for_each(|e| println!("  error: {e}"));
            }
            state.profiles.iter().for_each(|p| println!("profile: {}", p.name));
            state.warnings.iter().for_each(|w| println!("warning: {w}"));
            println!("undo steps: {}", state.undo_count);
            Ok(true)
        }
        ["list", tool, search @ ..] => {
            let search = search.join(" ").to_lowercase();
            for i in engine.list(tool)? {
                let line = format!("{}\t{}\t{}", i.id, i.title, i.kind);
                if line.to_lowercase().contains(&search) {
                    println!("{line}");
                }
            }
            Ok(true)
        }
        ["set", pairs @ ..] if !pairs.is_empty() => {
            let mut selection = Selection::new();
            for pair in pairs {
                let (tool, item) =
                    pair.split_once('=').ok_or_else(|| Error::msg("expected <tool>=<item>"))?;
                selection.entry(tool.into()).or_default().push(item.into());
            }
            Ok(report(engine.apply("Command line", &selection)?))
        }
        ["apply", name @ ..] if !name.is_empty() => {
            let name = name.join(" ");
            let profile = engine
                .state()?
                .profiles
                .into_iter()
                .find(|p| p.name.eq_ignore_ascii_case(&name))
                .ok_or_else(|| Error::msg(format!("no profile called \"{name}\"")))?;
            Ok(report(engine.apply(&profile.name, &profile.items)?))
        }
        ["undo"] => Ok(report(engine.undo()?)),
        ["restore-original"] => Ok(report(engine.restore_original()?)),
        _ => Err(Error::msg(USAGE)),
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match run(&args) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::FAILURE,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}
