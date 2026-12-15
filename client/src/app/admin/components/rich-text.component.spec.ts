import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RichTextComponent } from "./rich-text.component";

/** Renders the component, and so builds its editor (`afterNextRender`). */
async function render(fixture: ComponentFixture<RichTextComponent>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
}

function textOf(fixture: ComponentFixture<RichTextComponent>): string {
  const editable = (fixture.nativeElement as HTMLElement).querySelector(".ProseMirror");
  if (!editable) {
    throw new Error("Expected the editor to exist");
  }
  return editable.textContent.trim();
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("RichTextComponent", () => {
  it("shows what the form wrote before the editor existed", async () => {
    const fixture = TestBed.createComponent(RichTextComponent);
    fixture.componentInstance.writeValue("<p>Early.</p>");
    await render(fixture);
    expect(textOf(fixture)).toBe("Early.");
  });

  it("shows what the form writes later", async () => {
    const fixture = TestBed.createComponent(RichTextComponent);
    await render(fixture);
    fixture.componentInstance.writeValue("<p>Later.</p>");
    expect(textOf(fixture)).toBe("Later.");
  });

  // WebKit 27.2 (Playwright 1.66) runs microtasks inside Tiptap's constructor: ngModel's first
  // write then lands while `editor` is still unset, after the editor was seeded from `pending`.
  it("shows what the form writes while the editor is being built", async () => {
    const fixture = TestBed.createComponent(RichTextComponent);
    vi.spyOn(Editor.prototype, "mount").mockImplementationOnce(function (this: Editor, element) {
      fixture.componentInstance.writeValue("<p>During.</p>");
      // The once-implementation is spent, so this reaches the real mount.
      this.mount(element);
    });
    await render(fixture);
    expect(textOf(fixture)).toBe("During.");
  });
});
