# Example 07: Styling & Properties (React)

This project demonstrates how to set default global styles and customize individual properties of markups (Callout Notes, Rectangles, Arrows, Textboxes, Freehand Ink) inside a React 19 application.

---

## What This Example Demonstrates

1. **Global Default Appearance:**
   - Define fallback properties for new markup elements (Stroke Color, Fill Color, Line Thickness, Solid/Dashed/Dotted styles, Transparency).
   - Apply settings globally using `viewer.styles.setGlobalAppearance(...)`.
2. **Dynamic Markup Overrides:**
   - Detect selected annotations via the `selected` event.
   - Retrieve properties sheet using `viewer.styles.getAnnotationProperties({ guid })`.
   - Update styles dynamically on the *selected annotation only* using `viewer.styles.setAnnotationProperties(...)`.
3. **Advanced Markup Settings:**
   - **Fill Color & Transparency:** Set border stroke colors and fill colors (including a custom transparent options).
   - **Line Styling:** solid, dashed, or dotted lines.
   - **Locked Status:** Set the `locked` property to prevent accidentally dragging or resizing important markup elements.
   - **Editable Textboxes:** Edit note/text text contents dynamically via a textbox input area.
4. **Markups List Inspection:**
   - Browse existing markups, toggle visibility states, and delete selected items.

---

## How to Run This Example

1. Open your terminal in this directory (`examples/react-vite/07-styling-and-properties`).
2. Install package dependencies:
   ```bash
   npm install
   ```
3. Run the local development server:
   ```bash
   npm run dev
   ```
4. Open the local address in your browser to start drawing, inspecting, styling, and override properties.
