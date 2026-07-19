# Example 02: Annotations & Styling (Angular)

This project demonstrates how to set active drawing modes (Select, Rectangle, Arrow, Text, Erase), customize styling properties dynamically, and inspect attributes of selected annotations inside an Angular 22 application.

---

## What This Example Demonstrates

1. **Toolbar Drawing Tools:**
   - Programmatically set active markup drawing tools (Rectangle, Arrow, Textbox) or activate the Eraser tool.
   - Clears active tools to return to Select/Navigation mode.
2. **Properties Inspector Panel:**
   - Preset stroke colors and a custom HTML color picker.
   - Line width slider control.
   - Opacity slider control (reverses transparency logic: opacity = 100 - transparency).
3. **Selected Annotations Inspection:**
   - Subscribes to the `selected` event.
   - Pulls individual style attributes via `viewer.styles.getAnnotationProperties(...)` and maps them to Signals to update sliders and presets dynamically.
4. **Auto-Save & Deletion Actions:**
   - Commits markups instantly on the `created` event callback if the Auto-Save checkbox is checked.
   - Removes selected markup items programmatically from the view card.
5. **No-Ref Reactive Bindings:**
   - Unlike React, because Angular class instance handlers run in persistent class context, signal values can be read directly by calling them (e.g. `this.isAutoSave()`) inside async event listener callbacks without any stale closure concerns.

---

## How to Run This Example

1. Open your terminal in this directory (`examples/angular/02-annotations-and-styling`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Start the Angular local development server:
   ```bash
   npm run start
   ```
4. Open the local address (usually `http://localhost:4200`) in your browser to test annotations drawing and styling.
