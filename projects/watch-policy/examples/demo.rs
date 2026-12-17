use watch_policy::{BackoffPolicy, Health, WatchEvent, Watcher};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let policy = BackoffPolicy::new(3, 12, 2)?;
    let mut watcher = Watcher::new(0, policy);

    watcher.failure(0)?;
    println!("after first failure: {:?}", watcher.status());

    watcher.failure(3)?;
    println!("after second failure: {:?}", watcher.status());

    watcher.pause(4)?;
    println!("paused: {:?}", watcher.status());
    watcher.resume(20)?;

    let events = watcher.success(25, String::from("ready"))?;
    for event in events {
        let WatchEvent::ObservationChanged {
            at,
            previous,
            current,
        } = event;
        println!("change at {at}: {previous:?} -> {current}");
    }

    let repeated = watcher.success(28, String::from("ready"))?;
    println!(
        "repeated value: {} event(s), health: {:?}",
        repeated.len(),
        watcher.health()
    );
    assert_eq!(watcher.health(), Health::Healthy);

    Ok(())
}
