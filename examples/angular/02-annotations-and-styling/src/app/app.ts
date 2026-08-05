import { Component, signal, viewChild, ElementRef, OnInit, OnDestroy, effect } from '@angular/core';
import { createViewer } from '@rasterex/viewer';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  protected readonly DEFAULT_PDF_1_PRESET = 'https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf';
  protected readonly DEFAULT_PDF_2_PRESET = 'https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf';
  protected readonly colorPresets = ['#ff0000', '#0000ff', '#22b14c', '#eab308', '#ffffff', '#000000'];

  // Signals for binding
  protected readonly status = signal<'disconnected' | 'mounting' | 'handshaking' | 'ready' | 'error'>('disconnected');
  protected readonly logText = signal('Waiting for connection...');
  protected readonly isLogError = signal(false);
  protected readonly isSidebarVisible = signal(true);
  protected readonly isHandshakeLoading = signal(true);
  protected readonly isDocLoading = signal(false);
  protected readonly docLoadingText = signal('Loading remote document...');
  protected readonly inputUrl = signal(this.DEFAULT_PDF_1_PRESET);
  protected readonly isButtonsDisabled = signal(true);
  protected readonly pageLabel = signal('Page: -- / --');

  // Drawing tools signals
  protected readonly activeTool = signal<'select' | 'rect' | 'arrow' | 'text' | 'erase'>('select');

  // Properties signals
  protected readonly strokeColor = signal('#ff0000');
  protected readonly lineWidth = signal(3);
  protected readonly opacity = signal(100);
  protected readonly isAutoSave = signal(true);

  // Inspected markup signals
  protected readonly selectedGuid = signal<string | null>(null);
  protected readonly selectedType = signal('MARKUP');
  protected readonly selectedAuthor = signal('Guest');
  protected readonly selectedDate = signal('N/A');

  // ViewChild reference to container
  private readonly rxViewerContainer = viewChild<ElementRef<HTMLDivElement>>('rxViewer');
  private viewer: any = null;

  constructor() {
    // Reactive synchronization for drawing tools & appearance settings
    effect(() => {
      const tool = this.activeTool();
      const color = this.strokeColor();
      const width = this.lineWidth();
      const op = this.opacity();
      const trans = 100 - op;
      const guid = this.selectedGuid();

      if (!this.viewer || this.status() !== 'ready') return;

      // 1. Tool selection style synchronization
      if (tool === 'select') {
        this.viewer.tools.clear();
      } else {
        let action = '';
        if (tool === 'rect') action = 'SHAPE_RECTANGLE';
        else if (tool === 'arrow') action = 'ARROW_SINGLE_END';
        else if (tool === 'text') action = 'TEXT';
        else if (tool === 'erase') action = 'ERASE';

        if (action) {
          this.viewer.tools.set({
            action,
            group: 'annotation',
            style: {
              strokeColor: color,
              strokeWidth: width,
              strokeOpacity: op / 100
            }
          });
        }
      }

      // 2. Apply properties to active selection or defaults
      if (guid) {
        this.viewer.styles.setAnnotationProperties({
          guid,
          props: {
            strokeColor: color,
            lineWidth: width,
            transparency: trans
          }
        });
      } else {
        this.viewer.styles.setGlobalAppearance({
          strokeColor: color,
          lineWidth: width,
          transparency: trans
        });
      }
    });
  }

  ngOnInit() {
    setTimeout(() => {
      this.initializeViewer();
    }, 0);

    const updateWindowWidth = () => {
      document.documentElement.style.setProperty('--window-width', window.innerWidth.toString());
    };
    window.addEventListener('resize', updateWindowWidth);
    updateWindowWidth();

    // Escape key helper to return to select tool
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.setTool('select');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
  }

  ngOnDestroy() {
    if (this.viewer) {
      this.viewer.destroy();
      this.logMessage('Viewer instance destroyed.');
    }
  }

  protected toggleSidebar() {
    this.isSidebarVisible.set(!this.isSidebarVisible());
  }

  protected closeSidebar() {
    this.isSidebarVisible.set(false);
  }

  protected onUrlInput(val: string) {
    this.inputUrl.set(val);
  }

  protected setTool(tool: 'select' | 'rect' | 'arrow' | 'text' | 'erase') {
    this.activeTool.set(tool);
    this.logMessage(`${tool.toUpperCase()} Tool activated.`);
  }

  protected isCustomColorActive() {
    return !this.colorPresets.includes(this.strokeColor().toLowerCase());
  }

  protected handleColorChange(color: string) {
    this.strokeColor.set(color);
  }

  protected handleLineWidthChange(val: string) {
    this.lineWidth.set(parseInt(val, 10));
  }

  protected handleOpacityChange(val: string) {
    this.opacity.set(parseInt(val, 10));
  }

  private logMessage(message: string, isError = false) {
    const timestamp = new Date().toLocaleTimeString();
    this.logText.set(`[${timestamp}] ${message}`);
    this.isLogError.set(isError);
  }

  private updateStatus(state: 'disconnected' | 'mounting' | 'handshaking' | 'ready' | 'error', message: string) {
    this.status.set(state);
    this.logMessage(message, state === 'error');
  }

  private async initializeViewer() {
    const container = this.rxViewerContainer();
    if (!container) {
      this.updateStatus('error', 'Viewport container element not found.');
      return;
    }

    this.updateStatus('mounting', 'Mounting iframe in container...');

    try {
      this.viewer = createViewer({
        container: container.nativeElement,
        viewerUrl: 'https://sandbox.rasterex.com',
        debug: true,
        iframeAttributes: {
          scrolling: 'no'
        }
      });

      this.viewer.diagnostics.on('iframe.mount.resolved', () => {
        this.updateStatus('handshaking', 'Iframe mounted. Waiting for ready handshake...');
      });

      this.viewer.diagnostics.on('handshake.complete', (event: any) => {
        this.updateStatus('ready', `Viewer connection ready! Canvas v${event.canvasVersion}`);
        this.isHandshakeLoading.set(false);
        this.isButtonsDisabled.set(false);

        // Apply initial global styles
        const trans = 100 - this.opacity();
        this.viewer.styles.setGlobalAppearance({
          strokeColor: this.strokeColor(),
          lineWidth: this.lineWidth(),
          transparency: trans
        });
      });

      this.viewer.diagnostics.on('transport.error', (event: any) => {
        const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
        this.logMessage(`Transport Error: ${errorMsg}`, true);
      });

      await this.viewer.mount();
      await this.viewer.ready();

      // Documents API Events
      this.viewer.documents.on('opening', (event: any) => {
        const name = event.displayName || 'document';
        this.logMessage(`Opening file: ${name}`);
        this.docLoadingText.set(`Opening file: ${name}...`);
        this.isDocLoading.set(true);

        this.selectedGuid.set(null);
        this.pageLabel.set('Page: -- / --');

        if (window.innerWidth < 900) {
          this.closeSidebar();
        }
      });

      this.viewer.documents.on('opened', (event: any) => {
        this.logMessage(`Document loaded successfully: ${event.activeId}`);
        this.isDocLoading.set(false);
        this.pageLabel.set(`Page: 1 / ${event.pageList?.pageCount ?? 1}`);
      });

      this.viewer.documents.on('failed', (event: any) => {
        this.logMessage(`Document load failed: ${event.error.message}`, true);
        this.isDocLoading.set(false);
      });

      // Annotation API Events
      this.viewer.annotations.on('created', async (event: any) => {
        const guid = typeof event.data === 'string' ? event.data : (event.data?.UniqueID || event.guid);
        this.logMessage(`Annotation Created [GUID: ${guid.slice(0, 8)}...]`);

        if (this.isAutoSave()) {
          try {
            this.logMessage('Auto-saving markups...');
            await this.viewer.annotations.save();
            this.logMessage('Markups saved successfully.');
          } catch (err: any) {
            this.logMessage(`Auto-Save Error: ${err.message}`, true);
          }
        }
      });

      this.viewer.annotations.on('selected', async (event: any) => {
        const guid = event.guid;
        this.selectedGuid.set(guid);
        this.logMessage(`Annotation Selected [GUID: ${guid.slice(0, 8)}...]`);

        try {
          this.logMessage(`Retrieving properties for ${guid.slice(0, 8)}...`);
          const result = await this.viewer.styles.getAnnotationProperties({ guid });

          if (result.success && result.props) {
            const props = result.props;
            this.selectedType.set(String(result.type || 'MARKUP').toUpperCase());
            this.selectedAuthor.set(String(result.author || 'Guest'));
            this.selectedDate.set(
              typeof result.timestamp === 'number' || typeof result.timestamp === 'string' || typeof result.timestamp === 'bigint'
                ? new Date(Number(result.timestamp)).toLocaleString()
                : 'N/A'
            );

            // Sync inspector inputs without triggering effect re-run cycles
            if (props.strokeColor) {
              this.strokeColor.set(props.strokeColor);
            }
            if (props.lineWidth) {
              this.lineWidth.set(props.lineWidth);
            }
            if (props.transparency !== undefined) {
              this.opacity.set(100 - props.transparency);
            }
          }
        } catch (err: any) {
          this.logMessage(`Properties Fetch Error: ${err.message}`, true);
        }
      });

      this.viewer.annotations.on('deleted', (event: any) => {
        const guid = event.guid;
        this.logMessage(`Annotation Deleted [GUID: ${guid.slice(0, 8)}...]`);

        if (this.selectedGuid() === guid) {
          this.selectedGuid.set(null);
        }
      });

    } catch (error: any) {
      this.updateStatus('error', `Initialization failed: ${error.message}`);
    }
  }

  protected async handleOpenUrl() {
    const url = this.inputUrl().trim();
    if (!url) return;
    this.openDocument(url);
  }

  protected async handlePresetClick(url: string, name: string, cacheId: string) {
    this.inputUrl.set(url);
    if (!this.viewer || this.status() !== 'ready') return;
    this.openDocument(url, name, cacheId);
  }

  private async openDocument(url: string, name?: string, cacheId?: string) {
    if (!this.viewer || this.status() !== 'ready') return;
    this.isDocLoading.set(true);

    const displayName = name || url.split('/').pop() || 'drawing.dwg';
    try {
      await this.viewer.documents.open({
        url,
        displayName,
        cacheId
      });
    } catch (err: any) {
      this.logMessage(`Open Error: ${err.message}`, true);
      this.isDocLoading.set(false);
    }
  }

  protected async handleSaveMarkups() {
    if (!this.viewer || this.status() !== 'ready') return;
    try {
      this.logMessage('Saving markup changes to document...');
      await this.viewer.annotations.save();
      this.logMessage('Markups saved successfully.');
    } catch (err: any) {
      this.logMessage(`Save Error: ${err.message}`, true);
    }
  }

  protected handleDeleteSelected() {
    const guid = this.selectedGuid();
    if (guid && this.viewer && this.status() === 'ready') {
      this.logMessage(`Deleting markup ${guid.slice(0, 8)}...`);
      this.viewer.annotations.delete({ guid });
    }
  }
}
