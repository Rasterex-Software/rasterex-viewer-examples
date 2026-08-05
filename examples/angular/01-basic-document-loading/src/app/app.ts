import { Component, signal, viewChild, ElementRef, OnInit, OnDestroy } from '@angular/core';
import { createViewer } from '@rasterex/viewer';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  protected readonly DEFAULT_PDF_1_PRESET = 'https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf';
  protected readonly DEFAULT_PDF_2_PRESET = 'https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf';

  // Signals for state binding
  protected readonly status = signal<'disconnected' | 'mounting' | 'handshaking' | 'ready' | 'error'>('disconnected');
  protected readonly logText = signal('Waiting for connection...');
  protected readonly isLogError = signal(false);
  protected readonly isSidebarVisible = signal(true);
  protected readonly isHandshakeLoading = signal(true);
  protected readonly isDocLoading = signal(false);
  protected readonly docLoadingText = signal('Loading remote document...');
  protected readonly inputUrl = signal('https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf');
  protected readonly showMeta = signal(false);
  protected readonly fileName = signal('');
  protected readonly fileExtension = signal('');
  protected readonly pageLabel = signal('-- / --');
  protected readonly isButtonsDisabled = signal(true);

  // ViewChild reference to container
  private readonly rxViewerContainer = viewChild<ElementRef<HTMLDivElement>>('rxViewer');
  private viewer: any = null;

  ngOnInit() {
    // Wait for next tick to ensure ViewChild reference is resolved
    setTimeout(() => {
      this.initializeViewer();
    }, 0);

    const updateWindowWidth = () => {
      document.documentElement.style.setProperty('--window-width', window.innerWidth.toString());
    };
    window.addEventListener('resize', updateWindowWidth);
    updateWindowWidth();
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
      this.updateStatus('error', 'Viewport container element not found in DOM.');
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

      // Diagnostics listeners
      this.viewer.diagnostics.on('iframe.mount.resolved', (event: any) => {
        this.logMessage(`IFrame mounted: ${event.sdkInstanceId}`);
      });

      this.viewer.diagnostics.on('handshake.complete', (event: any) => {
        this.logMessage(`Protocol Handshake established. Canvas version: ${event.canvasVersion}`);
      });

      this.viewer.diagnostics.on('transport.error', (event: any) => {
        const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
        this.logMessage(`Transport error encountered: ${errorMsg}`, true);
      });

      // Mount & Handshake
      await this.viewer.mount();
      this.updateStatus('handshaking', 'Viewer mounted. Waiting for ready handshake...');

      await this.viewer.ready();
      this.updateStatus('ready', 'Viewer ready to load documents.');
      this.isHandshakeLoading.set(false);
      this.isButtonsDisabled.set(false);

      // Documents events binding
      this.viewer.documents.on('opening', (event: any) => {
        const name = event.displayName || 'document';
        this.logMessage(`Opening file: ${name}`);
        this.docLoadingText.set(`Loading ${name}...`);
        this.isDocLoading.set(true);
        this.showMeta.set(false);

        // Auto collapse sidebar on mobile
        if (window.innerWidth < 900) {
          this.closeSidebar();
        }
      });

      this.viewer.documents.on('fileInfo', (event: any) => {
        if (event.fileInfo) {
          this.showMeta.set(true);
          this.fileName.set(event.fileInfo.name || 'Unknown Document');
          const ext = event.fileInfo.url ? event.fileInfo.url.split('.').pop()?.toUpperCase() || 'N/A' : 'N/A';
          this.fileExtension.set(ext);
        }
      });

      this.viewer.documents.on('pageList', (event: any) => {
        this.pageLabel.set(`${event.currentPage} / ${event.pageCount}`);
      });

      this.viewer.documents.on('opened', (event: any) => {
        this.logMessage(`Document loaded successfully! Active file ID: ${event.activeId}`);
        this.isDocLoading.set(false);
      });

      this.viewer.documents.on('failed', (event: any) => {
        this.logMessage(`Document load failed: ${event.error.message}`, true);
        this.showMeta.set(false);
        this.isDocLoading.set(false);
      });

    } catch (error: any) {
      this.updateStatus('error', `Initialization failed: ${error.message}`);
    }
  }

  protected async handleOpenUrl() {
    const url = this.inputUrl().trim();
    if (!url) {
      this.logMessage('Please enter a valid document URL first.', true);
      return;
    }

    if (!this.viewer || this.status() !== 'ready') return;
    const fileName = url.split('/').pop() || 'drawing.dwg';

    try {
      await this.viewer.documents.open({
        url,
        displayName: fileName,
        cacheId: `cache_${fileName}`
      });
    } catch (err: any) {
      this.logMessage(`Open Error: ${err.message}`, true);
    }
  }

  protected async handlePresetClick(url: string, name: string, cacheId: string) {
    this.inputUrl.set(url);
    if (!this.viewer || this.status() !== 'ready') return;

    try {
      await this.viewer.documents.open({
        url,
        displayName: name,
        cacheId
      });
    } catch (err: any) {
      this.logMessage(`Preset Open Error: ${err.message}`, true);
    }
  }
}
