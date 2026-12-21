use std::io::{self, BufRead};
fn main() -> io::Result<()> {
    for line in io::stdin().lock().lines() {
        println!("{}", agentreach_numerics::evaluate(&line?));
    }
    Ok(())
}
