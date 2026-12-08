export function focusDraftError(root: HTMLElement): boolean {
    const invalid = Array.from(root.querySelectorAll<HTMLElement>('[aria-invalid="true"], .error'));
    for (const element of invalid) {
        for (
            let ancestor = element.parentElement;
            ancestor && ancestor !== root;
            ancestor = ancestor.parentElement
        ) {
            if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
        }
    }
    const first = invalid.find(
        (element) =>
            element.matches('[aria-invalid="true"]') &&
            !element.matches(':disabled') &&
            element.getClientRects().length > 0,
    );
    if (!first) return false;
    first.focus();
    return true;
}
