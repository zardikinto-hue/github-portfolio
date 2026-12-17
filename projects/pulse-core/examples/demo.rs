use pulse_core::{Favorites, Queue, RepeatMode, Track, TrackId};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut queue = Queue::new();
    for (id, title, artist) in [
        (101, "Soft Signal", "Northbound"),
        (102, "Blue Hour", "Daylight Club"),
        (103, "Open Road", "Low Tide"),
        (104, "Small Satellites", "Northbound"),
    ] {
        queue.add(Track::new(TrackId::new(id), title, artist))?;
    }

    queue.shuffle(42);
    queue.set_repeat_mode(RepeatMode::All);
    println!(
        "Playback order: {:?}",
        queue.ids_in_playback_order().collect::<Vec<_>>()
    );
    if let Some(track) = queue.next_track() {
        println!("Now playing: {} — {}", track.artist(), track.title());
    }
    if let Some(track) = queue.next_track() {
        println!("Next: {} — {}", track.artist(), track.title());
    }

    let mut favorites = Favorites::new();
    favorites.import([TrackId::new(101), TrackId::new(103)]);
    favorites.set_favorite(TrackId::new(103), false);
    favorites.set_favorite(TrackId::new(104), true);
    favorites.import([TrackId::new(101), TrackId::new(103), TrackId::new(102)]);
    println!("Favorites after refresh: {:?}", favorites.favorites());

    Ok(())
}
