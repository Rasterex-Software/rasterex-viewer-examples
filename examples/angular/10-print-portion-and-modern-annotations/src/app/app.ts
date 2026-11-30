import { afterNextRender, Component, ElementRef, inject, DestroyRef, signal, viewChild } from '@angular/core';
import { createWorkspace, initialState } from './workspace';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  readonly state = signal(initialState);
  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('viewer');
  protected controls?: ReturnType<typeof createWorkspace>;

  constructor() {
    afterNextRender(() => {
      this.controls = createWorkspace(this.container().nativeElement, state => this.state.set(state));
      void this.controls.start();
    });
    inject(DestroyRef).onDestroy(() => this.controls?.destroy());
  }
}
