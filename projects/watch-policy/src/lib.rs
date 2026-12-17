use std::error::Error;
use std::fmt;

pub type LogicalTime = u64;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct BackoffPolicy {
    initial_delay: LogicalTime,
    max_delay: LogicalTime,
    multiplier: LogicalTime,
}

impl BackoffPolicy {
    pub fn new(
        initial_delay: LogicalTime,
        max_delay: LogicalTime,
        multiplier: LogicalTime,
    ) -> Result<Self, BackoffError> {
        if initial_delay == 0 {
            return Err(BackoffError::InitialDelayMustBePositive);
        }
        if max_delay < initial_delay {
            return Err(BackoffError::MaxDelayBelowInitial);
        }
        if multiplier < 2 {
            return Err(BackoffError::MultiplierTooSmall);
        }

        Ok(Self {
            initial_delay,
            max_delay,
            multiplier,
        })
    }

    pub const fn initial_delay(self) -> LogicalTime {
        self.initial_delay
    }

    pub const fn max_delay(self) -> LogicalTime {
        self.max_delay
    }

    pub const fn multiplier(self) -> LogicalTime {
        self.multiplier
    }

    pub fn delay_for_failures(self, consecutive_failures: u32) -> LogicalTime {
        let mut delay = self.initial_delay;
        let mut remaining = consecutive_failures.saturating_sub(1);

        while remaining > 0 && delay < self.max_delay {
            delay = capped_mul(delay, self.multiplier, self.max_delay);
            remaining -= 1;
        }

        delay
    }
}

fn capped_mul(left: LogicalTime, right: LogicalTime, cap: LogicalTime) -> LogicalTime {
    if left > cap / right {
        cap
    } else {
        left * right
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BackoffError {
    InitialDelayMustBePositive,
    MaxDelayBelowInitial,
    MultiplierTooSmall,
}

impl fmt::Display for BackoffError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InitialDelayMustBePositive => f.write_str("initial delay must be positive"),
            Self::MaxDelayBelowInitial => {
                f.write_str("maximum delay must not be below initial delay")
            }
            Self::MultiplierTooSmall => f.write_str("multiplier must be at least 2"),
        }
    }
}

impl Error for BackoffError {}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Health {
    Unknown,
    Healthy,
    Unhealthy,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WatchEvent<T> {
    ObservationChanged {
        at: LogicalTime,
        previous: Option<T>,
        current: T,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WatchStatus {
    pub paused: bool,
    pub exhausted: bool,
    pub next_due: Option<LogicalTime>,
    pub last_success: Option<LogicalTime>,
    pub health: Health,
    pub consecutive_failures: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WatchError {
    Paused,
    Exhausted,
    AlreadyPaused,
    NotPaused,
    TimeWentBackwards {
        at: LogicalTime,
        previous: LogicalTime,
    },
    NotDue {
        at: LogicalTime,
        next_due: LogicalTime,
    },
}

impl fmt::Display for WatchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Paused => f.write_str("watcher is paused"),
            Self::Exhausted => f.write_str("watcher has no representable future tick"),
            Self::AlreadyPaused => f.write_str("watcher is already paused"),
            Self::NotPaused => f.write_str("watcher is not paused"),
            Self::TimeWentBackwards { at, previous } => {
                write!(
                    f,
                    "tick {at} is earlier than the previous transition at {previous}"
                )
            }
            Self::NotDue { at, next_due } => {
                write!(f, "watcher is not due at tick {at}; next due at {next_due}")
            }
        }
    }
}

impl Error for WatchError {}

#[derive(Clone, Debug)]
pub struct Watcher<T> {
    policy: BackoffPolicy,
    paused: bool,
    exhausted: bool,
    next_due: Option<LogicalTime>,
    paused_due: Option<LogicalTime>,
    last_success: Option<LogicalTime>,
    last_transition: LogicalTime,
    health: Health,
    consecutive_failures: u32,
    observation: Option<T>,
}

impl<T> Watcher<T> {
    pub fn new(start_at: LogicalTime, policy: BackoffPolicy) -> Self {
        Self {
            policy,
            paused: false,
            exhausted: false,
            next_due: Some(start_at),
            paused_due: None,
            last_success: None,
            last_transition: start_at,
            health: Health::Unknown,
            consecutive_failures: 0,
            observation: None,
        }
    }

    pub const fn policy(&self) -> BackoffPolicy {
        self.policy
    }

    pub const fn is_paused(&self) -> bool {
        self.paused
    }

    pub const fn is_exhausted(&self) -> bool {
        self.exhausted
    }

    pub const fn is_due(&self, at: LogicalTime) -> bool {
        !self.paused && !self.exhausted && matches!(self.next_due, Some(next_due) if at >= next_due)
    }

    pub const fn next_due(&self) -> Option<LogicalTime> {
        self.next_due
    }

    pub const fn last_success(&self) -> Option<LogicalTime> {
        self.last_success
    }

    pub const fn health(&self) -> Health {
        self.health
    }

    pub const fn consecutive_failures(&self) -> u32 {
        self.consecutive_failures
    }

    pub fn observation(&self) -> Option<&T> {
        self.observation.as_ref()
    }

    pub const fn status(&self) -> WatchStatus {
        WatchStatus {
            paused: self.paused,
            exhausted: self.exhausted,
            next_due: self.next_due,
            last_success: self.last_success,
            health: self.health,
            consecutive_failures: self.consecutive_failures,
        }
    }

    pub fn pause(&mut self, at: LogicalTime) -> Result<(), WatchError> {
        self.ensure_time(at)?;
        if self.exhausted {
            return Err(WatchError::Exhausted);
        }
        if self.paused {
            return Err(WatchError::AlreadyPaused);
        }

        self.paused_due = Some(
            self.next_due
                .expect("an active watcher always has a due time")
                .saturating_sub(at),
        );
        self.next_due = None;
        self.paused = true;
        self.last_transition = at;
        Ok(())
    }

    pub fn resume(&mut self, at: LogicalTime) -> Result<(), WatchError> {
        self.ensure_time(at)?;
        if !self.paused {
            return Err(WatchError::NotPaused);
        }

        let remaining = self
            .paused_due
            .take()
            .expect("a paused watcher stores its remaining delay");
        self.next_due = at.checked_add(remaining);
        self.exhausted = self.next_due.is_none();
        self.paused = false;
        self.last_transition = at;
        Ok(())
    }

    fn ensure_time(&self, at: LogicalTime) -> Result<(), WatchError> {
        if at < self.last_transition {
            Err(WatchError::TimeWentBackwards {
                at,
                previous: self.last_transition,
            })
        } else {
            Ok(())
        }
    }
}

impl<T: Clone + Eq> Watcher<T> {
    pub fn success(
        &mut self,
        at: LogicalTime,
        observation: T,
    ) -> Result<Vec<WatchEvent<T>>, WatchError> {
        self.ensure_due(at)?;

        let event = if self.observation.as_ref() == Some(&observation) {
            None
        } else {
            Some(WatchEvent::ObservationChanged {
                at,
                previous: self.observation.clone(),
                current: observation.clone(),
            })
        };

        self.observation = Some(observation);
        self.last_success = Some(at);
        self.health = Health::Healthy;
        self.consecutive_failures = 0;
        self.next_due = at.checked_add(self.policy.initial_delay());
        self.exhausted = self.next_due.is_none();
        self.last_transition = at;

        Ok(event.into_iter().collect())
    }

    pub fn failure(&mut self, at: LogicalTime) -> Result<(), WatchError> {
        self.ensure_due(at)?;

        self.consecutive_failures = self.consecutive_failures.saturating_add(1);
        self.health = Health::Unhealthy;
        let delay = self.policy.delay_for_failures(self.consecutive_failures);
        self.next_due = at.checked_add(delay);
        self.exhausted = self.next_due.is_none();
        self.last_transition = at;
        Ok(())
    }

    fn ensure_due(&self, at: LogicalTime) -> Result<(), WatchError> {
        self.ensure_time(at)?;
        if self.paused {
            return Err(WatchError::Paused);
        }
        if self.exhausted {
            return Err(WatchError::Exhausted);
        }

        match self.next_due {
            Some(next_due) if at >= next_due => Ok(()),
            Some(next_due) => Err(WatchError::NotDue { at, next_due }),
            None => Err(WatchError::Exhausted),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_busy_loop_backoff_configuration() {
        assert_eq!(
            BackoffPolicy::new(0, 10, 2),
            Err(BackoffError::InitialDelayMustBePositive)
        );
        assert_eq!(
            BackoffPolicy::new(5, 4, 2),
            Err(BackoffError::MaxDelayBelowInitial)
        );
        assert_eq!(
            BackoffPolicy::new(5, 10, 1),
            Err(BackoffError::MultiplierTooSmall)
        );
    }

    #[test]
    fn backoff_grows_and_stays_at_cap_without_overflow() {
        let policy = BackoffPolicy::new(4, 100, 2).unwrap();

        assert_eq!(policy.delay_for_failures(0), 4);
        assert_eq!(policy.delay_for_failures(1), 4);
        assert_eq!(policy.delay_for_failures(2), 8);
        assert_eq!(policy.delay_for_failures(5), 64);
        assert_eq!(policy.delay_for_failures(u32::MAX), 100);

        let near_max = BackoffPolicy::new(u64::MAX / 2 + 1, u64::MAX, 2).unwrap();
        assert_eq!(near_max.delay_for_failures(2), u64::MAX);
    }

    #[test]
    fn failure_backoff_resets_after_success() {
        let policy = BackoffPolicy::new(5, 40, 2).unwrap();
        let mut watcher = Watcher::<&str>::new(0, policy);

        watcher.failure(0).unwrap();
        assert_eq!(watcher.next_due(), Some(5));
        watcher.failure(5).unwrap();
        assert_eq!(watcher.next_due(), Some(15));
        watcher.success(15, "ready").unwrap();
        assert_eq!(watcher.next_due(), Some(20));
        assert_eq!(watcher.consecutive_failures(), 0);
        watcher.failure(20).unwrap();
        assert_eq!(watcher.next_due(), Some(25));
    }

    #[test]
    fn pause_blocks_attempts_and_resume_preserves_or_catches_up_due_time() {
        let policy = BackoffPolicy::new(10, 20, 2).unwrap();
        let mut watcher = Watcher::<u8>::new(0, policy);

        watcher.failure(0).unwrap();
        watcher.pause(0).unwrap();
        assert_eq!(watcher.status().next_due, None);
        assert_eq!(watcher.failure(100), Err(WatchError::Paused));

        watcher.resume(5).unwrap();
        assert_eq!(watcher.next_due(), Some(15));
        watcher.pause(7).unwrap();
        watcher.resume(50).unwrap();
        assert_eq!(watcher.next_due(), Some(58));
        watcher.success(58, 1).unwrap();
        assert!(!watcher.is_paused());
    }

    #[test]
    fn repeated_observations_do_not_create_duplicate_events() {
        let policy = BackoffPolicy::new(5, 20, 2).unwrap();
        let mut watcher = Watcher::new(0, policy);

        let first = watcher.success(0, String::from("same")).unwrap();
        assert_eq!(first.len(), 1);
        assert_eq!(watcher.health(), Health::Healthy);
        assert_eq!(watcher.last_success(), Some(0));

        let repeated = watcher.success(5, String::from("same")).unwrap();
        assert!(repeated.is_empty());
        assert_eq!(watcher.last_success(), Some(5));

        let changed = watcher.success(10, String::from("new")).unwrap();
        assert_eq!(
            changed,
            vec![WatchEvent::ObservationChanged {
                at: 10,
                previous: Some(String::from("same")),
                current: String::from("new"),
            }]
        );
    }

    #[test]
    fn failure_at_last_tick_exhausts_future_schedule_without_repeating() {
        let policy = BackoffPolicy::new(u64::MAX, u64::MAX, 2).unwrap();
        let mut watcher = Watcher::<u8>::new(u64::MAX, policy);

        watcher.failure(u64::MAX).unwrap();
        assert_eq!(watcher.next_due(), None);
        assert!(watcher.is_exhausted());
        assert!(!watcher.is_due(u64::MAX));
        assert_eq!(watcher.failure(u64::MAX), Err(WatchError::Exhausted));
    }

    #[test]
    fn success_at_last_tick_exhausts_future_schedule_without_repeating() {
        let policy = BackoffPolicy::new(1, 1, 2).unwrap();
        let mut watcher = Watcher::<u8>::new(u64::MAX, policy);

        watcher.success(u64::MAX, 1).unwrap();
        assert!(watcher.is_exhausted());
        assert_eq!(watcher.next_due(), None);
        assert_eq!(watcher.success(u64::MAX, 1), Err(WatchError::Exhausted));
    }

    #[test]
    fn exact_last_tick_remains_available_once() {
        let policy = BackoffPolicy::new(1, 1, 2).unwrap();
        let mut watcher = Watcher::<u8>::new(u64::MAX - 1, policy);
        watcher.failure(u64::MAX - 1).unwrap();
        assert_eq!(watcher.next_due(), Some(u64::MAX));
        assert!(!watcher.is_exhausted());
        assert!(watcher.is_due(u64::MAX));
        watcher.failure(u64::MAX).unwrap();
        assert!(!watcher.is_due(u64::MAX));
        assert_eq!(watcher.failure(u64::MAX), Err(WatchError::Exhausted));
    }

    #[test]
    fn resume_overflow_is_terminal_and_cannot_panic_on_pause() {
        let policy = BackoffPolicy::new(5, 5, 2).unwrap();
        let mut watcher = Watcher::<u8>::new(0, policy);
        watcher.failure(0).unwrap();
        watcher.pause(1).unwrap();
        watcher.resume(u64::MAX - 1).unwrap();
        assert!(!watcher.is_paused());
        assert!(watcher.is_exhausted());
        assert_eq!(watcher.next_due(), None);
        assert_eq!(watcher.pause(u64::MAX), Err(WatchError::Exhausted));
    }

    #[test]
    fn attempts_before_due_are_rejected_without_mutating_state() {
        let policy = BackoffPolicy::new(5, 20, 2).unwrap();
        let mut watcher = Watcher::<u8>::new(0, policy);
        watcher.failure(0).unwrap();

        assert_eq!(
            watcher.success(4, 1),
            Err(WatchError::NotDue { at: 4, next_due: 5 })
        );
        assert_eq!(
            watcher.status(),
            WatchStatus {
                paused: false,
                exhausted: false,
                next_due: Some(5),
                last_success: None,
                health: Health::Unhealthy,
                consecutive_failures: 1,
            }
        );
    }

    #[test]
    fn time_cannot_move_backwards_between_transitions() {
        let policy = BackoffPolicy::new(5, 20, 2).unwrap();
        let mut watcher = Watcher::<u8>::new(10, policy);

        assert_eq!(
            watcher.pause(9),
            Err(WatchError::TimeWentBackwards {
                at: 9,
                previous: 10,
            })
        );
        assert!(!watcher.is_paused());
    }
}
