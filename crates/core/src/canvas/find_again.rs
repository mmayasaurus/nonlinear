use nonlinear_wire::{Found, ScreenPart};

/// A name or ID that occurs twice can't identify a part. Never break a tie by
/// the order of the parts, which can change with the width of the screen.
pub fn find_again(part: &ScreenPart, new: &[ScreenPart]) -> (Option<usize>, Found) {
    let only = |matches: &dyn Fn(&ScreenPart) -> bool| {
        let mut all = new.iter().enumerate().filter(|(_, p)| matches(p));
        let (i, _) = all.next()?;
        all.next().is_none().then_some(i)
    };
    if let Some(name) = part.name.as_deref().filter(|s| !s.trim().is_empty())
        && let Some(i) = only(&|p| p.name.as_deref() == Some(name))
    {
        return (Some(i), Found::Sure);
    }
    if let Some(id) = part.id.as_deref().filter(|s| !s.trim().is_empty())
        && let Some(i) = only(&|p| p.id.as_deref() == Some(id))
    {
        return (Some(i), Found::Sure);
    }
    let same = |p: &ScreenPart| p.role == part.role && p.text == part.text;
    if let Some(i) = only(&same) {
        return (Some(i), Found::Sure);
    }
    let mut closest = None;
    let mut best = usize::MAX;
    for (i, p) in new.iter().enumerate().filter(|(_, p)| same(p)) {
        // Count the steps up to the common parent and back down.
        let a = part.path.split('/');
        let b = p.path.split('/');
        let shared = a.clone().zip(b.clone()).take_while(|(x, y)| x == y).count();
        let distance = a.count() + b.count() - 2 * shared;
        if distance < best {
            closest = Some(i);
            best = distance;
        } else if distance == best {
            closest = None;
        }
    }
    if let Some(i) = closest.or_else(|| only(&|p| p.role == part.role && p.path == part.path)) {
        return (Some(i), Found::Guess);
    }
    (None, Found::Lost)
}
