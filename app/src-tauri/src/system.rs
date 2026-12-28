//! Processor, memory and drive use for the PC status widget.

use std::time::{Duration, Instant};

use serde::Serialize;
use sysinfo::{Disks, Pid, ProcessRefreshKind, ProcessesToUpdate, System};

#[derive(Clone, Serialize)]
pub struct Stats {
    cpu: f32,
    mem: Memory,
    disk: Option<Drive>,
}

#[derive(Clone, Serialize)]
struct Memory {
    used: f64,
    total: u64,
    free: u64,
}

#[derive(Clone, Serialize)]
struct Drive {
    used: f64,
    free: u64,
}

pub struct Monitor {
    system: System,
    last: Option<(Instant, Stats)>,
}

impl Monitor {
    pub fn new() -> Self {
        let mut system = System::new();
        system.refresh_cpu_usage();
        Self { system, last: None }
    }

    pub fn read(&mut self) -> Stats {
        // Several windows ask; processor use needs time between readings.
        if let Some((at, stats)) = &self.last {
            if at.elapsed() < Duration::from_millis(1500) {
                return stats.clone();
            }
        }
        self.system.refresh_cpu_usage();
        self.system.refresh_memory();
        let (total, free) = (self.system.total_memory(), self.system.available_memory());
        let main_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "/".into());
        let disk = Disks::new_with_refreshed_list()
            .iter()
            .find(|d| d.mount_point().to_string_lossy().starts_with(&main_drive))
            .map(|d| Drive {
                used: 1.0 - d.available_space() as f64 / d.total_space().max(1) as f64,
                free: d.available_space(),
            });
        let stats = Stats {
            cpu: self.system.global_cpu_usage() / 100.0,
            mem: Memory { used: 1.0 - free as f64 / total.max(1) as f64, total, free },
            disk,
        };
        self.last = Some((Instant::now(), stats.clone()));
        stats
    }
}

/// What the app itself takes, with the browser processes that draw its windows.
#[derive(Clone, Serialize)]
pub struct OwnUse {
    /// Bytes.
    memory: u64,
    /// Part of the whole processor, 0 to 1.
    cpu: f32,
}

/// Takes `time`, because processor use is measured over a while.
pub fn own_use(time: Duration) -> OwnUse {
    let mut system = System::new();
    let mut refresh = || {
        let kind = ProcessRefreshKind::nothing().with_memory().with_cpu();
        system.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    };
    refresh();
    std::thread::sleep(time);
    refresh();
    let all = system.processes();
    let ours = |start: Pid| {
        let mut pid = Some(start);
        // A short limit, because Windows reuses numbers and that could make a circle.
        (0..8).any(|_| {
            let found = pid == Some(Pid::from_u32(std::process::id()));
            pid = pid.and_then(|p| all.get(&p)?.parent());
            found
        })
    };
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get()) as f32;
    let (memory, cpu) = all
        .iter()
        .filter(|(pid, _)| ours(**pid))
        .fold((0, 0.0), |(m, c), (_, p)| (m + p.memory(), c + p.cpu_usage()));
    OwnUse { memory, cpu: cpu / 100.0 / cores }
}
