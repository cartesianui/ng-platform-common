import { BsModalRef } from 'ngx-bootstrap/modal';

/**
 * Opens a window over a form without giving the page its scrollbar back when the window closes. ngx-bootstrap clears
 * the body's `overflow-y` on close, also when a drawer below had set it: the page's scrollbar then came back beside the
 * drawer and everything in the drawer moved.
 */
export function keepPageScroll(show: () => BsModalRef): BsModalRef {
  const before = document.body.style.overflowY;
  const ref = show();
  if (before === 'hidden') {
    // After ngx-bootstrap's own reset. Not when the drawer has gone too: the page has to scroll again then.
    ref.onHidden?.subscribe(() => setTimeout(() => {
      if (document.querySelector('.offcanvas.show, modal-container')) document.body.style.overflowY = before;
    }));
  }
  return ref;
}
