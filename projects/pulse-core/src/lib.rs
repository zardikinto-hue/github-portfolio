use std::collections::HashSet;
use std::error::Error;
use std::fmt;

#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct TrackId(u64);

impl TrackId {
    pub const fn new(value: u64) -> Self {
        Self(value)
    }

    pub const fn get(self) -> u64 {
        self.0
    }
}

impl fmt::Display for TrackId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Track {
    id: TrackId,
    title: String,
    artist: String,
}

impl Track {
    pub fn new(id: TrackId, title: impl Into<String>, artist: impl Into<String>) -> Self {
        Self {
            id,
            title: title.into(),
            artist: artist.into(),
        }
    }

    pub const fn id(&self) -> TrackId {
        self.id
    }

    pub fn title(&self) -> &str {
        &self.title
    }

    pub fn artist(&self) -> &str {
        &self.artist
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum RepeatMode {
    #[default]
    Off,
    All,
    One,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct DuplicateTrackId(pub TrackId);

impl fmt::Display for DuplicateTrackId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "track ID {} is already in the queue", self.0)
    }
}

impl Error for DuplicateTrackId {}

#[derive(Clone, Debug, Default)]
pub struct Queue {
    tracks: Vec<Track>,
    order: Vec<usize>,
    cursor: Option<usize>,
    repeat: RepeatMode,
    shuffled: bool,
}

impl Queue {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&mut self, track: Track) -> Result<(), DuplicateTrackId> {
        if self.tracks.iter().any(|existing| existing.id == track.id) {
            return Err(DuplicateTrackId(track.id));
        }

        self.order.push(self.tracks.len());
        self.tracks.push(track);
        Ok(())
    }

    pub fn tracks(&self) -> &[Track] {
        &self.tracks
    }

    pub fn ids_in_playback_order(&self) -> impl ExactSizeIterator<Item = TrackId> + '_ {
        self.order.iter().map(|&index| self.tracks[index].id)
    }

    pub fn current(&self) -> Option<&Track> {
        self.cursor.map(|position| self.track_at(position))
    }

    pub fn play(&mut self, id: TrackId) -> Option<&Track> {
        let index = self.tracks.iter().position(|track| track.id == id)?;
        self.cursor = self
            .order
            .iter()
            .position(|&ordered_index| ordered_index == index);
        self.current()
    }

    pub fn next_track(&mut self) -> Option<&Track> {
        let len = self.order.len();
        if len == 0 {
            return None;
        }

        let next_position = match self.cursor {
            None => 0,
            Some(position) if self.repeat == RepeatMode::One => position,
            Some(position) if position + 1 < len => position + 1,
            Some(_) if self.repeat == RepeatMode::All => 0,
            Some(_) => return None,
        };
        self.cursor = Some(next_position);
        Some(self.track_at(next_position))
    }

    pub fn previous(&mut self) -> Option<&Track> {
        let len = self.order.len();
        if len == 0 {
            return None;
        }

        let previous_position = match self.cursor {
            None => return None,
            Some(position) if self.repeat == RepeatMode::One => position,
            Some(position) if position > 0 => position - 1,
            Some(_) if self.repeat == RepeatMode::All => len - 1,
            Some(_) => return None,
        };
        self.cursor = Some(previous_position);
        Some(self.track_at(previous_position))
    }

    pub fn repeat_mode(&self) -> RepeatMode {
        self.repeat
    }

    pub fn set_repeat_mode(&mut self, mode: RepeatMode) {
        self.repeat = mode;
    }

    pub fn is_shuffled(&self) -> bool {
        self.shuffled
    }

    pub fn shuffle(&mut self, seed: u64) {
        let played_end = self.cursor.map_or(0, |position| position + 1);
        let mut order = self.order[..played_end].to_vec();
        let played: HashSet<usize> = order.iter().copied().collect();
        let mut upcoming: Vec<usize> = (0..self.tracks.len())
            .filter(|index| !played.contains(index))
            .collect();

        let mut random = SplitMix64::new(seed);
        for index in (1..upcoming.len()).rev() {
            let other = random.below((index + 1) as u64) as usize;
            upcoming.swap(index, other);
        }

        order.extend(upcoming);
        self.order = order;
        self.shuffled = true;
    }

    pub fn clear_shuffle(&mut self) {
        let current_id = self.current().map(Track::id);
        self.order = (0..self.tracks.len()).collect();
        self.cursor = current_id.and_then(|id| {
            self.order
                .iter()
                .position(|&index| self.tracks[index].id == id)
        });
        self.shuffled = false;
    }

    fn track_at(&self, position: usize) -> &Track {
        &self.tracks[self.order[position]]
    }
}

#[derive(Clone, Debug, Default)]
pub struct Favorites {
    imported: HashSet<TrackId>,
    local: HashSet<TrackId>,
    excluded: HashSet<TrackId>,
}

impl Favorites {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn import<I>(&mut self, ids: I)
    where
        I: IntoIterator<Item = TrackId>,
    {
        self.imported = ids.into_iter().collect();
    }

    pub fn set_favorite(&mut self, id: TrackId, favorite: bool) {
        if favorite {
            self.excluded.remove(&id);
            self.local.insert(id);
        } else {
            self.local.remove(&id);
            self.excluded.insert(id);
        }
    }

    pub fn is_favorite(&self, id: TrackId) -> bool {
        !self.excluded.contains(&id) && (self.imported.contains(&id) || self.local.contains(&id))
    }

    pub fn favorites(&self) -> Vec<TrackId> {
        let mut ids: Vec<_> = self
            .imported
            .union(&self.local)
            .copied()
            .filter(|id| !self.excluded.contains(id))
            .collect();
        ids.sort_unstable();
        ids
    }
}

struct SplitMix64(u64);

impl SplitMix64 {
    fn new(seed: u64) -> Self {
        Self(seed)
    }

    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut value = self.0;
        value = (value ^ (value >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        value = (value ^ (value >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        value ^ (value >> 31)
    }

    fn below(&mut self, bound: u64) -> u64 {
        let threshold = bound.wrapping_neg() % bound;
        loop {
            let value = self.next();
            if value >= threshold {
                return value % bound;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn id(value: u64) -> TrackId {
        TrackId::new(value)
    }

    fn track(value: u64) -> Track {
        Track::new(id(value), format!("Track {value}"), "Demo artist")
    }

    fn queue(count: u64) -> Queue {
        let mut queue = Queue::new();
        for value in 1..=count {
            queue.add(track(value)).unwrap();
        }
        queue
    }

    fn ids(queue: &Queue) -> Vec<TrackId> {
        queue.ids_in_playback_order().collect()
    }

    #[test]
    fn track_ids_are_stable_and_duplicate_adds_are_rejected() {
        let mut queue = Queue::new();
        let original = Track::new(id(41), "First", "Artist");
        queue.add(original.clone()).unwrap();

        assert_eq!(original.id().get(), 41);
        assert_eq!(queue.add(track(41)), Err(DuplicateTrackId(id(41))));
        assert_eq!(queue.tracks(), &[original]);
    }

    #[test]
    fn empty_queue_has_no_transitions() {
        let mut queue = Queue::new();
        assert!(queue.current().is_none());
        assert!(queue.next_track().is_none());
        assert!(queue.previous().is_none());
    }

    #[test]
    fn repeat_off_stops_at_both_ends() {
        let mut queue = queue(2);
        assert_eq!(queue.previous(), None);
        assert_eq!(queue.next_track().unwrap().id(), id(1));
        assert_eq!(queue.next_track().unwrap().id(), id(2));
        assert_eq!(queue.next_track(), None);
        assert_eq!(queue.current().unwrap().id(), id(2));
        assert_eq!(queue.previous().unwrap().id(), id(1));
        assert_eq!(queue.previous(), None);
        assert_eq!(queue.current().unwrap().id(), id(1));
    }

    #[test]
    fn repeat_all_wraps_next_and_previous() {
        let mut queue = queue(3);
        queue.set_repeat_mode(RepeatMode::All);

        assert_eq!(queue.previous(), None);
        assert_eq!(queue.next_track().unwrap().id(), id(1));
        assert_eq!(queue.previous().unwrap().id(), id(3));
        assert_eq!(queue.next_track().unwrap().id(), id(1));
        queue.play(id(3));
        assert_eq!(queue.next_track().unwrap().id(), id(1));
    }

    #[test]
    fn repeat_one_keeps_the_current_track_in_both_directions() {
        let mut queue = queue(3);
        queue.play(id(2));
        queue.set_repeat_mode(RepeatMode::One);

        assert_eq!(queue.next_track().unwrap().id(), id(2));
        assert_eq!(queue.previous().unwrap().id(), id(2));
        assert_eq!(queue.current().unwrap().id(), id(2));
    }

    #[test]
    fn play_selects_by_id_and_unknown_ids_leave_state_unchanged() {
        let mut queue = queue(3);
        assert_eq!(queue.play(id(3)).unwrap().id(), id(3));
        assert!(queue.play(id(99)).is_none());
        assert_eq!(queue.current().unwrap().id(), id(3));
        assert_eq!(queue.previous().unwrap().id(), id(2));
    }

    #[test]
    fn seeded_shuffle_is_repeatable_and_preserves_every_track_once() {
        let mut first = queue(40);
        let mut second = queue(40);
        first.shuffle(0x5eed);
        second.shuffle(0x5eed);

        let first_ids = ids(&first);
        assert_eq!(first_ids, ids(&second));
        assert_ne!(first_ids, (1..=40).map(id).collect::<Vec<_>>());
        let unique: HashSet<_> = first_ids.iter().copied().collect();
        assert_eq!(unique.len(), 40);
        assert_eq!(first_ids.len(), 40);
        assert!(first.is_shuffled());
    }

    #[test]
    fn shuffle_keeps_history_and_current_then_shuffles_only_unplayed_tracks() {
        let mut queue = queue(6);
        queue.next_track();
        queue.next_track();
        queue.play(id(3));
        queue.shuffle(12);

        assert_eq!(&ids(&queue)[..3], &[id(1), id(2), id(3)]);
        assert_eq!(queue.current().unwrap().id(), id(3));
        assert_eq!(queue.previous().unwrap().id(), id(2));
        assert_eq!(queue.next_track().unwrap().id(), id(3));

        let all_ids = ids(&queue);
        assert_eq!(all_ids.len(), 6);
        assert_eq!(all_ids.iter().copied().collect::<HashSet<_>>().len(), 6);
    }

    #[test]
    fn reshuffling_with_same_seed_rebuilds_the_same_upcoming_order() {
        let mut queue = queue(8);
        queue.play(id(4));
        queue.shuffle(7);
        let first = ids(&queue);
        queue.shuffle(7);
        assert_eq!(ids(&queue), first);
    }

    #[test]
    fn clear_shuffle_restores_insertion_order_and_keeps_current_track() {
        let mut queue = queue(5);
        queue.shuffle(2);
        queue.play(id(4));
        queue.clear_shuffle();

        assert!(!queue.is_shuffled());
        assert_eq!(ids(&queue), (1..=5).map(id).collect::<Vec<_>>());
        assert_eq!(queue.current().unwrap().id(), id(4));
        assert_eq!(queue.next_track().unwrap().id(), id(5));
    }

    #[test]
    fn adding_after_shuffle_keeps_new_track_once() {
        let mut queue = queue(3);
        queue.shuffle(3);
        queue.add(track(4)).unwrap();

        let all_ids = ids(&queue);
        assert_eq!(all_ids.len(), 4);
        assert_eq!(all_ids.iter().copied().collect::<HashSet<_>>().len(), 4);
        assert!(all_ids.contains(&id(4)));
    }

    #[test]
    fn single_track_repeats_without_changing_identity() {
        let mut queue = queue(1);
        queue.set_repeat_mode(RepeatMode::All);
        assert_eq!(queue.next_track().unwrap().id(), id(1));
        assert_eq!(queue.next_track().unwrap().id(), id(1));
        assert_eq!(queue.previous().unwrap().id(), id(1));
    }

    #[test]
    fn favorites_import_is_deduplicated_sorted_and_replaced() {
        let mut favorites = Favorites::new();
        favorites.import([id(3), id(1), id(3)]);
        assert_eq!(favorites.favorites(), vec![id(1), id(3)]);

        favorites.import([id(2)]);
        assert_eq!(favorites.favorites(), vec![id(2)]);
    }

    #[test]
    fn local_favorite_survives_import_replacement() {
        let mut favorites = Favorites::new();
        favorites.set_favorite(id(8), true);
        favorites.import([id(1)]);

        assert_eq!(favorites.favorites(), vec![id(1), id(8)]);
    }

    #[test]
    fn removing_imported_favorite_does_not_resurrect_on_later_import() {
        let mut favorites = Favorites::new();
        favorites.import([id(5), id(6)]);
        favorites.set_favorite(id(5), false);
        assert_eq!(favorites.favorites(), vec![id(6)]);

        favorites.import([id(5), id(7)]);
        assert_eq!(favorites.favorites(), vec![id(7)]);
        assert!(!favorites.is_favorite(id(5)));
    }

    #[test]
    fn removing_before_first_import_still_excludes_future_import() {
        let mut favorites = Favorites::new();
        favorites.set_favorite(id(11), false);
        favorites.import([id(11)]);

        assert!(favorites.favorites().is_empty());
        assert!(!favorites.is_favorite(id(11)));
    }

    #[test]
    fn favoriting_again_clears_the_import_exclusion() {
        let mut favorites = Favorites::new();
        favorites.import([id(9)]);
        favorites.set_favorite(id(9), false);
        favorites.set_favorite(id(9), true);

        assert_eq!(favorites.favorites(), vec![id(9)]);
        favorites.set_favorite(id(9), false);
        favorites.import([id(9)]);
        assert!(favorites.favorites().is_empty());
    }
}
