export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Some web views refuse the modern way, so fall back to copying a hidden selection.
    const focused = document.activeElement;
    const box = document.createElement("textarea");
    box.value = text;
    box.style.cssText = "position:fixed;opacity:0";
    document.body.append(box);
    box.select();
    const copied = document.execCommand("copy");
    box.remove();
    if (focused instanceof HTMLElement) focused.focus();
    if (!copied) throw new Error("The web view did not allow copying");
  }
}
