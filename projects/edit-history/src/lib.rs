use std::collections::VecDeque;
use std::error::Error;
use std::fmt;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HistoryError {
    CapacityMustBePositive,
}

impl fmt::Display for HistoryError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::CapacityMustBePositive => f.write_str("history capacity must be positive"),
        }
    }
}

impl Error for HistoryError {}

#[derive(Clone, Debug)]
pub struct History<T> {
    states: VecDeque<T>,
    cursor: usize,
    capacity: usize,
}

impl<T> History<T> {
    pub fn with_capacity(initial: T, capacity: usize) -> Result<Self, HistoryError> {
        if capacity == 0 {
            return Err(HistoryError::CapacityMustBePositive);
        }
        let mut states = VecDeque::with_capacity(capacity);
        states.push_back(initial);
        Ok(Self {
            states,
            cursor: 0,
            capacity,
        })
    }

    pub fn current(&self) -> &T {
        &self.states[self.cursor]
    }

    pub fn commit(&mut self, state: T) {
        self.states.truncate(self.cursor + 1);
        self.states.push_back(state);
        self.cursor = self.states.len() - 1;
        while self.states.len() > self.capacity {
            self.states.pop_front();
            self.cursor -= 1;
        }
    }

    pub fn undo(&mut self) -> Option<&T> {
        if !self.can_undo() {
            return None;
        }
        self.cursor -= 1;
        Some(self.current())
    }

    pub fn redo(&mut self) -> Option<&T> {
        if !self.can_redo() {
            return None;
        }
        self.cursor += 1;
        Some(self.current())
    }

    pub fn can_undo(&self) -> bool {
        self.cursor > 0
    }

    pub fn can_redo(&self) -> bool {
        self.cursor + 1 < self.states.len()
    }

    pub fn len(&self) -> usize {
        self.states.len()
    }

    pub fn is_empty(&self) -> bool {
        self.states.is_empty()
    }

    pub const fn capacity(&self) -> usize {
        self.capacity
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zero_capacity_is_rejected() {
        assert!(matches!(
            History::with_capacity("start", 0),
            Err(HistoryError::CapacityMustBePositive)
        ));
    }

    #[test]
    fn undo_and_redo_move_between_committed_states() {
        let mut history = History::with_capacity("start", 4).unwrap();
        history.commit("middle");
        history.commit("finish");

        assert_eq!(history.undo(), Some(&"middle"));
        assert_eq!(history.undo(), Some(&"start"));
        assert_eq!(history.undo(), None);
        assert_eq!(history.redo(), Some(&"middle"));
        assert_eq!(history.redo(), Some(&"finish"));
        assert_eq!(history.redo(), None);
    }

    #[test]
    fn commit_after_undo_discards_the_redo_branch() {
        let mut history = History::with_capacity(4, 4).unwrap();
        history.commit(1);
        history.commit(2);
        history.undo();
        history.commit(3);

        assert_eq!(*history.current(), 3);
        assert!(!history.can_redo());
        assert_eq!(history.len(), 3);
    }

    #[test]
    fn capacity_evicts_oldest_states_and_keeps_current() {
        let mut history = History::with_capacity(0, 2).unwrap();
        history.commit(1);
        history.commit(2);
        history.commit(3);

        assert_eq!(history.len(), 2);
        assert_eq!(*history.current(), 3);
        assert_eq!(history.undo(), Some(&2));
        assert_eq!(history.undo(), None);
    }

    #[test]
    fn failed_navigation_does_not_change_current_state() {
        let mut history = History::with_capacity("only", 2).unwrap();

        assert_eq!(history.undo(), None);
        assert_eq!(history.redo(), None);
        assert_eq!(history.current(), &"only");
    }

    #[test]
    fn owned_states_do_not_need_clone_or_eq() {
        struct Draft(String);
        let mut history = History::with_capacity(Draft(String::from("a")), 2).unwrap();
        history.commit(Draft(String::from("b")));

        assert_eq!(history.current().0, "b");
        assert_eq!(history.undo().map(|draft| draft.0.as_str()), Some("a"));
    }
}
