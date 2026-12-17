use edit_history::History;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut history = History::with_capacity(String::from("first draft"), 3)?;
    history.commit(String::from("clearer draft"));
    history.commit(String::from("ready to share"));
    println!("current: {}", history.current());
    println!("undo: {}", history.undo().unwrap());
    println!("redo available: {}", history.can_redo());
    Ok(())
}
