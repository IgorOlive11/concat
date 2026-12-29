fn main() {
    for c in photocraft_engine::command_specs() {
        println!("{}\t{}\t{}", c.id, c.label, c.params.replace('\n', " "));
    }
}
