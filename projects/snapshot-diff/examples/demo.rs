use snapshot_diff::{Change, Snapshot};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let before = Snapshot::try_from_entries([
        ("tea", ("Green tea", true)),
        ("coffee", ("Coffee beans", true)),
        ("oats", ("Rolled oats", false)),
    ])?;
    let after = Snapshot::try_from_entries([
        ("coffee", ("Coffee beans", false)),
        ("oats", ("Rolled oats", true)),
        ("rice", ("Brown rice", true)),
    ])?;

    for change in before.diff(&after).changes() {
        match change {
            Change::Added { key, value } => println!("added {key}: {value:?}"),
            Change::Removed { key, value } => println!("removed {key}: {value:?}"),
            Change::Updated { key, before, after } => {
                println!("updated {key}: {before:?} -> {after:?}")
            }
        }
    }

    Ok(())
}
