use std::collections::btree_map::{BTreeMap, Iter};
use std::error::Error;
use std::fmt;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Snapshot<K, V> {
    entries: BTreeMap<K, V>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DuplicateKey<K>(pub K);

impl<K: fmt::Debug> fmt::Display for DuplicateKey<K> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "duplicate snapshot key: {:?}", self.0)
    }
}

impl<K: fmt::Debug> Error for DuplicateKey<K> {}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Change<K, V> {
    Added { key: K, value: V },
    Removed { key: K, value: V },
    Updated { key: K, before: V, after: V },
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct SnapshotDiff<K, V> {
    changes: Vec<Change<K, V>>,
}

impl<K, V> Snapshot<K, V>
where
    K: Ord + Clone,
{
    pub fn try_from_entries<I>(entries: I) -> Result<Self, DuplicateKey<K>>
    where
        I: IntoIterator<Item = (K, V)>,
    {
        let mut map = BTreeMap::new();
        for (key, value) in entries {
            if map.contains_key(&key) {
                return Err(DuplicateKey(key));
            }
            map.insert(key, value);
        }
        Ok(Self { entries: map })
    }

    pub fn get(&self, key: &K) -> Option<&V> {
        self.entries.get(key)
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    pub fn iter(&self) -> Iter<'_, K, V> {
        self.entries.iter()
    }
}

impl<K, V> Snapshot<K, V>
where
    K: Ord + Clone,
    V: Clone + Eq,
{
    pub fn diff(&self, other: &Self) -> SnapshotDiff<K, V> {
        let mut before = self.entries.iter().peekable();
        let mut after = other.entries.iter().peekable();
        let mut changes = Vec::new();

        loop {
            match (before.peek(), after.peek()) {
                (None, None) => break,
                (Some((key, value)), None) => {
                    changes.push(Change::Removed {
                        key: (*key).clone(),
                        value: (*value).clone(),
                    });
                    before.next();
                }
                (None, Some((key, value))) => {
                    changes.push(Change::Added {
                        key: (*key).clone(),
                        value: (*value).clone(),
                    });
                    after.next();
                }
                (Some((before_key, before_value)), Some((after_key, after_value))) => {
                    match before_key.cmp(after_key) {
                        std::cmp::Ordering::Less => {
                            changes.push(Change::Removed {
                                key: (*before_key).clone(),
                                value: (*before_value).clone(),
                            });
                            before.next();
                        }
                        std::cmp::Ordering::Greater => {
                            changes.push(Change::Added {
                                key: (*after_key).clone(),
                                value: (*after_value).clone(),
                            });
                            after.next();
                        }
                        std::cmp::Ordering::Equal => {
                            if before_value != after_value {
                                changes.push(Change::Updated {
                                    key: (*before_key).clone(),
                                    before: (*before_value).clone(),
                                    after: (*after_value).clone(),
                                });
                            }
                            before.next();
                            after.next();
                        }
                    }
                }
            }
        }

        SnapshotDiff { changes }
    }
}

impl<K, V> SnapshotDiff<K, V> {
    pub fn changes(&self) -> &[Change<K, V>] {
        &self.changes
    }

    pub fn added_count(&self) -> usize {
        self.changes
            .iter()
            .filter(|change| matches!(change, Change::Added { .. }))
            .count()
    }

    pub fn removed_count(&self) -> usize {
        self.changes
            .iter()
            .filter(|change| matches!(change, Change::Removed { .. }))
            .count()
    }

    pub fn updated_count(&self) -> usize {
        self.changes
            .iter()
            .filter(|change| matches!(change, Change::Updated { .. }))
            .count()
    }

    pub fn is_empty(&self) -> bool {
        self.changes.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(
        entries: impl IntoIterator<Item = (&'static str, u8)>,
    ) -> Snapshot<&'static str, u8> {
        Snapshot::try_from_entries(entries).unwrap()
    }

    #[test]
    fn reports_added_removed_and_updated_entries_in_key_order() {
        let before = snapshot([("b", 2), ("c", 3), ("d", 4)]);
        let after = snapshot([("a", 1), ("b", 20), ("d", 4)]);

        assert_eq!(
            before.diff(&after).changes(),
            &[
                Change::Added { key: "a", value: 1 },
                Change::Updated {
                    key: "b",
                    before: 2,
                    after: 20
                },
                Change::Removed { key: "c", value: 3 },
            ]
        );
    }

    #[test]
    fn equal_snapshots_have_no_changes() {
        let one = snapshot([("a", 1), ("b", 2)]);
        let two = snapshot([("b", 2), ("a", 1)]);

        assert!(one.diff(&two).is_empty());
    }

    #[test]
    fn duplicate_keys_are_rejected() {
        assert_eq!(
            Snapshot::try_from_entries([("a", 1), ("a", 2)]),
            Err(DuplicateKey("a"))
        );
    }

    #[test]
    fn counts_match_emitted_changes() {
        let before = snapshot([("a", 1), ("b", 2)]);
        let after = snapshot([("b", 3), ("c", 4)]);
        let diff = before.diff(&after);

        assert_eq!(diff.added_count(), 1);
        assert_eq!(diff.removed_count(), 1);
        assert_eq!(diff.updated_count(), 1);
    }

    #[test]
    fn diff_does_not_mutate_inputs() {
        let before = snapshot([("a", 1)]);
        let after = snapshot([("a", 2)]);
        let _ = before.diff(&after);

        assert_eq!(before.get(&"a"), Some(&1));
        assert_eq!(after.get(&"a"), Some(&2));
    }
}
