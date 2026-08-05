import { Component, signal, viewChild, ElementRef, OnInit, OnDestroy, effect } from '@angular/core';
import { createViewer } from '@rasterex/viewer';

interface CustomScaleItem {
  label: string;
  value: string;
  preciseValue?: number;
  metric: number; // 1 = Metric, 2 = Imperial
  metricUnit: string;
  dimPrecision: number;
  isCustom: boolean;
  isSelected?: boolean;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  protected readonly DEFAULT_PDF_1_PRESET = 'https://res.cloudinary.com/dvgeew3bj/image/upload/v1779169700/Main_version_1.pdf_1_ifrgjq.pdf';
  protected readonly DEFAULT_PDF_2_PRESET = 'https://ontheline.trincoll.edu/images/bookdown/sample-local-pdf.pdf';

  // Signals for binding
  protected readonly status = signal<'disconnected' | 'mounting' | 'handshaking' | 'ready' | 'error'>('disconnected');
  protected readonly logText = signal('Waiting for connection...');
  protected readonly isLogError = signal(false);
  protected readonly isSidebarVisible = signal(true);
  protected readonly isHandshakeLoading = signal(true);
  protected readonly isDocLoading = signal(false);
  protected readonly docLoadingText = signal('Loading document files...');
  protected readonly inputUrl = signal('');

  // Toolbar & Measurement
  protected readonly activeTool = signal<'select' | 'length' | 'area' | 'path'>('select');
  protected readonly isCalibrating = signal(false);
  protected readonly activeCalibrationId = signal<string | null>(null);
  protected readonly latestMeasuredPixels = signal<number | null>(null);

  // Sidebar scale views
  protected readonly scaleStatus = signal<'Calibrated' | 'Uncalibrated'>('Uncalibrated');
  protected readonly scaleText = signal('1 px = 1 px');
  protected readonly scaleUnitSystem = signal('Metric');
  protected readonly scalePrecision = signal('0.00');
  protected readonly scalesList = signal<CustomScaleItem[]>([]);

  // Navigation Panel Tab State
  protected readonly activeTab = signal<'calibrate' | 'calculator'>('calibrate');

  // Step 2 Calibration Form
  protected readonly showCalibrationForm = signal(false);
  protected readonly calibSystem = signal<'METRIC' | 'IMPERIAL'>('METRIC');
  protected readonly metricVal = signal('1.0');
  protected readonly metricUnit = signal('Meter');
  protected readonly imperialFeet = signal('0');
  protected readonly imperialInches = signal('0');

  // Scale Calculator
  protected readonly calcSystem = signal<'METRIC' | 'IMPERIAL'>('METRIC');
  protected readonly calcSheet = signal('1');
  protected readonly calcActual = signal('1');
  protected readonly calcUnit = signal('Meter');
  protected readonly calcPrecision = signal('2');
  protected readonly calcSelectedPill = signal<string | null>(null);

  protected readonly metricPills = [
    { label: '1:10', ratio: '10' },
    { label: '1:20', ratio: '20' },
    { label: '1:50', ratio: '50' },
    { label: '1:100', ratio: '100' },
  ];

  protected readonly imperialPills = [
    { label: '1/8" = 1\'', ratio: '96' },
    { label: '1/4" = 1\'', ratio: '48' },
    { label: '1/2" = 1\'', ratio: '24' },
    { label: '1" = 1\'', ratio: '12' },
  ];

  private readonly rxViewerContainer = viewChild<ElementRef<HTMLDivElement>>('rxViewer');
  private viewer: any = null;

  constructor() {
    // Sync active tool changes to viewer
    effect(() => {
      const tool = this.activeTool();
      const statusVal = this.status();

      if (!this.viewer || statusVal !== 'ready') return;

      if (tool === 'select') {
        this.viewer.tools.clear();
        this.logMessage('Pointer Navigation Mode enabled.');
      } else {
        let action = '';
        if (tool === 'length') action = 'MEASURE_LENGTH';
        else if (tool === 'area') action = 'MEASURE_AREA';
        else if (tool === 'path') action = 'MEASURE_PATH';

        if (action) {
          this.viewer.tools.set({
            action,
            group: 'measurement'
          });
          this.logMessage(`${tool.toUpperCase()} Measurement Tool active.`);
        }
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
  }

  ngOnDestroy() {
    if (this.viewer) {
      this.viewer.destroy();
      this.logMessage('Viewer instance destroyed.');
    }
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

  // Local Storage Custom Scales Handlers
  private getLocalCustomScales(): CustomScaleItem[] {
    try {
      const raw = localStorage.getItem('rx_custom_scales');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private saveLocalCustomScales(scales: CustomScaleItem[]) {
    localStorage.setItem('rx_custom_scales', JSON.stringify(scales));
  }

  // Merge API scales with local custom presets
  private getMergedScales(apiScales: any[]): CustomScaleItem[] {
    const localCustom = this.getLocalCustomScales();
    const merged: CustomScaleItem[] = apiScales.map((s) => ({
      label: s.label,
      value: s.value,
      preciseValue: s.preciseValue,
      metric: s.metric === 'IMPERIAL' || s.metric === 2 ? 2 : 1,
      metricUnit: s.metricUnit,
      dimPrecision: s.dimPrecision,
      isCustom: false,
      isSelected: s.isSelected
    }));

    localCustom.forEach((local) => {
      const exists = merged.some((s) => s.label === local.label);
      if (!exists) {
        merged.push({
          ...local,
          isSelected: false
        });
      }
    });

    return merged;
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
      });

      this.viewer.diagnostics.on('transport.error', (event: any) => {
        const errorMsg = event.error instanceof Error ? event.error.message : String(event.error);
        this.logMessage(`Transport Error: ${errorMsg}`, true);
      });

      await this.viewer.mount();
      await this.viewer.ready();

      // Documents API Events
      this.viewer.documents.on('opening', (event: any) => {
        const fileName = event.displayName || 'document';
        this.logMessage(`Opening file: ${fileName}...`);
        this.docLoadingText.set(`Opening file: ${fileName}...`);
        this.isDocLoading.set(true);

        // Reset displays
        this.scaleStatus.set('Uncalibrated');
        this.scaleText.set('1 px = 1 px');
        this.scaleUnitSystem.set('Metric');
        this.scalePrecision.set('0.00');
        this.showCalibrationForm.set(false);
        this.latestMeasuredPixels.set(null);

        if (window.innerWidth < 900) {
          this.isSidebarVisible.set(false);
        }
      });

      this.viewer.documents.on('opened', (event: any) => {
        this.logMessage(`Document loaded successfully: ${event.activeId}`);
        this.isDocLoading.set(false);

        // Trigger scale snapshot request to retrieve scales
        this.viewer.measurements.scale.request();
      });

      this.viewer.documents.on('failed', (event: any) => {
        this.logMessage(`Document load failed: ${event.error.message}`, true);
        this.isDocLoading.set(false);
      });

      // Calibration V2 events
      this.viewer.measurements.calibration.on('finished', (event: any) => {
        const pixels = typeof event.measuredLength === 'number'
          ? event.measuredLength
          : parseFloat(String(event.measuredLength || '0'));

        this.logMessage(`Calibration line drawn. Measured pixels: ${pixels.toFixed(2)} px`);
        this.latestMeasuredPixels.set(pixels);
        this.isCalibrating.set(false);

        // Expand panels
        this.isSidebarVisible.set(true);
        this.showCalibrationForm.set(true);
        this.activeTool.set('select');
      });

      this.viewer.measurements.calibration.on('scaleCalculated', (event: any) => {
        this.logMessage(`Calibration scale calculated internally: ${event.scale.label}`);
      });

      // Scale snapshot updates
      this.viewer.measurements.scale.on('snapshot', (snapshot: any) => {
        console.log('Scales snapshot update:', snapshot);
        const selectedScale = snapshot.scales.find((s: any) => s.isSelected);
        if (selectedScale) {
          this.scaleStatus.set('Calibrated');
          this.scaleText.set(`${selectedScale.label} = ${selectedScale.value}`);
          const isImperial = selectedScale.metric === 'IMPERIAL' || selectedScale.metric === 2 || selectedScale.metric === '2';
          this.scaleUnitSystem.set(isImperial ? 'Imperial' : 'Metric');
          this.scalePrecision.set(selectedScale.dimPrecision.toString());
        } else {
          this.scaleStatus.set('Uncalibrated');
          this.scaleText.set('1 px = 1 px');
          this.scaleUnitSystem.set('Metric');
          this.scalePrecision.set('0.00');
        }

        // Merge and update active scales lists
        this.scalesList.set(this.getMergedScales(snapshot.scales));
      });

    } catch (error: any) {
      this.updateStatus('error', `Initialization failed: ${error.message}`);
      this.isHandshakeLoading.set(false);
    }
  }

  // Action Methods
  protected async handleOpenUrl() {
    const url = this.inputUrl().trim();
    if (!url) {
      this.logMessage('Please enter a valid document URL first.', true);
      return;
    }
    if (!this.viewer || this.status() !== 'ready') {
      this.logMessage('Viewer is not ready to open files.', true);
      return;
    }

    const fileName = url.split('/').pop() || 'document.pdf';
    try {
      await this.viewer.documents.open({
        url,
        displayName: fileName,
        cacheId: `cache_${fileName}`
      });
    } catch (err: any) {
      this.logMessage(`Open URL Error: ${err.message}`, true);
    }
  }

  protected async handlePresetClick(url: string, name: string, cacheId: string) {
    this.inputUrl.set(url);
    if (!this.viewer || this.status() !== 'ready') {
      this.logMessage('Viewer is not ready to open files.', true);
      return;
    }
    try {
      await this.viewer.documents.open({
        url,
        displayName: name,
        cacheId
      });
    } catch (err: any) {
      this.logMessage(`Preset Error: ${err.message}`, true);
    }
  }

  protected handleStartCalibration() {
    if (!this.viewer || this.status() !== 'ready') return;

    this.isCalibrating.set(true);
    this.latestMeasuredPixels.set(null);
    this.showCalibrationForm.set(false);

    const calibId = this.viewer.measurements.calibration.start();
    this.activeCalibrationId.set(calibId);
    this.logMessage('Calibration started: Draw a reference line of known length on the blueprint.');
  }

  protected handleCancelCalibration() {
    this.isCalibrating.set(false);
    const calibId = this.activeCalibrationId();
    if (calibId && this.viewer && this.status() === 'ready') {
      this.viewer.measurements.calibration.cancel({ requestId: calibId });
    }
    this.activeCalibrationId.set(null);
    if (this.viewer && this.status() === 'ready') {
      this.viewer.tools.clear();
    }
    this.activeTool.set('select');
    this.logMessage('Calibration process cancelled.');
  }

  protected async handleCalibrationFormSubmit(e: Event) {
    e.preventDefault();
    const calibId = this.activeCalibrationId();
    if (!calibId || !this.viewer || this.status() !== 'ready') {
      this.logMessage('No active calibration session found.', true);
      return;
    }

    try {
      this.logMessage('Calculating scale values...');
      const isMetric = this.calibSystem() === 'METRIC';
      let calculatedResult;

      if (isMetric) {
        calculatedResult = await this.viewer.measurements.calibration.calculate({
          requestId: calibId,
          measurementSystem: 1, // Metric
          metricUnit: this.metricUnit(),
          calibrateCorrectionMetricValue: parseFloat(this.metricVal()),
          dimPrecision: 2
        });
      } else {
        calculatedResult = await this.viewer.measurements.calibration.calculate({
          requestId: calibId,
          measurementSystem: 2, // Imperial
          calibrateCorrectionFeetValue: parseInt(this.imperialFeet(), 10),
          calibrateCorrectionInchValue: parseFloat(this.imperialInches()),
          dimPrecision: 2
        });
      }

      if (calculatedResult && calculatedResult.scale) {
        this.logMessage(`Scale calculated. Applying: ${calculatedResult.scale.label} = ${calculatedResult.scale.value}`);

        await this.viewer.measurements.calibration.apply({
          requestId: calibId,
          scale: calculatedResult.scale
        });

        this.logMessage('Calibration applied successfully.');
        this.viewer.measurements.scale.request(); // refresh scales
        this.showCalibrationForm.set(false);
        this.activeCalibrationId.set(null);
      }
    } catch (err: any) {
      this.logMessage(`Calibration Error: ${err.message}`, true);
    }
  }

  protected async handleSelectScale(scale: CustomScaleItem) {
    if (!this.viewer || this.status() !== 'ready') return;
    try {
      this.logMessage(`Selecting scale: ${scale.label}...`);
      await this.viewer.measurements.scale.add({
        scale: {
          ...scale,
          isSelected: true
        }
      });
    } catch (err: any) {
      this.logMessage(`Error selecting scale: ${err.message}`, true);
    }
  }

  protected handleDeleteCustomScale(label: string) {
    const current = this.getLocalCustomScales();
    const filtered = current.filter((s) => s.label !== label);
    this.saveLocalCustomScales(filtered);
    this.logMessage(`Deleted custom scale presets for '${label}'.`);

    if (this.viewer && this.status() === 'ready') {
      this.viewer.measurements.scale.request();
    }
  }

  protected handleCalculatorSubmit(e: Event) {
    e.preventDefault();
    if (!this.viewer || this.status() !== 'ready') return;

    const sheetVal = parseFloat(this.calcSheet());
    const actualVal = parseFloat(this.calcActual());

    if (isNaN(sheetVal) || isNaN(actualVal) || sheetVal <= 0 || actualVal <= 0) {
      this.logMessage('Please enter valid positive numbers for Sheet and Actual.', true);
      return;
    }

    const label = `1:${(actualVal / sheetVal).toFixed(1).replace(/\.0$/, '')}`;
    const value = (actualVal / sheetVal).toString();
    const preciseValue = actualVal / sheetVal;
    const numSystem = this.calcSystem() === 'METRIC' ? 1 : 2;

    try {
      this.logMessage(`Registering calculated scale: ${label}...`);

      const localCustom = this.getLocalCustomScales();
      const exists = localCustom.some((s) => s.label === label);
      if (!exists) {
        localCustom.push({
          label,
          value,
          preciseValue,
          metric: numSystem,
          metricUnit: this.calcUnit(),
          dimPrecision: parseInt(this.calcPrecision(), 10),
          isCustom: true
        });
        this.saveLocalCustomScales(localCustom);
      }

      this.viewer.measurements.scale.add({
        scale: {
          label,
          value,
          preciseValue,
          metric: numSystem,
          metricUnit: this.calcUnit(),
          dimPrecision: parseInt(this.calcPrecision(), 10),
          isSelected: true
        }
      });

      this.logMessage(`Calculated scale '${label}' applied.`);
      this.viewer.measurements.scale.request();
    } catch (err: any) {
      this.logMessage(`Scale Apply Error: ${err.message}`, true);
    }
  }

  protected handleCalculatorSystemChange(system: 'METRIC' | 'IMPERIAL') {
    this.calcSystem.set(system);
    this.calcSelectedPill.set(null);
    if (system === 'METRIC') {
      this.calcUnit.set('Meter');
    } else {
      this.calcUnit.set('Feet');
    }
  }

  protected handlePillClick(ratio: string) {
    this.calcSelectedPill.set(ratio);
    this.calcSheet.set('1');
    this.calcActual.set(ratio);
  }

  protected handleRefreshScales() {
    if (this.viewer && this.status() === 'ready') {
      this.logMessage('Re-requesting scales snapshot...');
      this.viewer.measurements.scale.request();
    }
  }

  protected toggleSidebar() {
    this.isSidebarVisible.set(!this.isSidebarVisible());
  }

  protected closeSidebar() {
    this.isSidebarVisible.set(false);
  }
}
