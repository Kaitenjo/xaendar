/**
 * Tells whether a click is the end of a selection of text: the browser fires one when the button of the mouse is
 * released, on the closest element holding both ends of the drag, which a reader copying a name or a price from a card
 * never means as a click on it.
 *
 * A selection made elsewhere is no reason to ignore a click: it stays while a button, or an element with
 * `user-select: none`, is clicked. Only where it starts tells them apart, read in the shadow root clicked, since an
 * engine gives what is selected in a shadow root as selected at its host, or as nothing.
 *
 * @param event - The click, being dispatched.
 * @returns Whether the pointer selected text of the element clicked: never for the click of a script.
 */
export function endsSelection(event: MouseEvent): boolean {
  const selection = event.detail ? getSelection() : null;
  if (!selection || !String(selection)) {
    return false;
  }

  const clicked = event.composedPath()[0] as Node;
  const { contains, getRootNode } = Node.prototype;
  // a form gives a field with the name of a method in its place
  return contains.call(clicked, startOf(selection, getRootNode.call(clicked)));
}

/**
 * Finds the node a selection starts in, as seen from a root.
 *
 * @param selection - The selection of the document.
 * @param root - The document, or the shadow root whose nodes are given as they are.
 * @returns The node, `null` in a Safari older than the options of `getComposedRanges`, which it refuses.
 */
function startOf(selection: Selection, root: Node): Node | null {
  try {
    // Chrome and Edge before 137 and Firefox before 142 have no `getComposedRanges`: the first ones give a selection by
    // shadow root, Firefox the nodes themselves
    const [range] = (selection as Partial<Selection>).getComposedRanges?.({ shadowRoots: root instanceof ShadowRoot ? [root] : [] })
      ?? [((root as Partial<Document>).getSelection?.() ?? selection).getRangeAt(0)];
    return range.startContainer;
  } catch {
    return null;
  }
}
