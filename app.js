// ApexFlow Manufacturing & Packing Unit Simulation Engine

class SimulationEngine {
  constructor() {
    // Application State
    this.isRunning = true;
    this.speed = 2; // Conveyor speed multiplier (1 to 5)
    this.defectRate = 0.05; // 5% default defect rate
    this.currentProductType = 'smart_device';
    
    // Telemetry Statistics
    this.stats = {
      totalItems: 0,
      passedItems: 0,
      defectedItems: 0,
      palletsFilled: 0,
      efficiency: 98.4, // Initial OEE %
      uptimeSeconds: 0,
      productionRate: 45 // Items per min
    };

    // Product Specifications
    this.products = {
      smart_device: { name: 'Smart Controller X1', color: '#00f2fe', width: 45, height: 30, baseRate: 48 },
      medical_kit: { name: 'Bio-Diagnostic Kit V2', color: '#10b981', width: 50, height: 35, baseRate: 36 },
      eco_bottle: { name: 'HydroFlow Smart Bottle', color: '#8b5cf6', width: 35, height: 50, baseRate: 55 }
    };

    // Conveyor Items List
    this.items = [];
    this.itemIdCounter = 1000;
    
    // Machinery Diagnostics State
    this.machinery = {
      dispenser: { name: 'Feed Hopper & Dispenser', code: 'FEED-01', temp: 38.5, tempMax: 65, vibration: 0.12, vibrationMax: 0.6, load: 32, status: 'nominal' },
      scanner: { name: 'Optical QA Laser Scanner', code: 'SCAN-04', temp: 31.2, tempMax: 50, vibration: 0.04, vibrationMax: 0.3, load: 15, status: 'nominal' },
      cartoner: { name: 'Pneumatic Cartoning Press', code: 'CART-02', temp: 54.8, tempMax: 90, vibration: 0.45, vibrationMax: 0.95, load: 68, status: 'nominal' },
      sealer: { name: 'Thermal Tape & Sealer', code: 'SEAL-09', temp: 182.4, tempMax: 220, vibration: 0.18, vibrationMax: 0.5, load: 45, status: 'nominal' },
      palletizer: { name: 'Multi-Axis Palletizing Arm', code: 'PAL-06', temp: 41.1, tempMax: 75, vibration: 0.31, vibrationMax: 0.8, load: 52, status: 'nominal' }
    };

    // Material Stock Inventory
    this.inventory = {
      smart_device: 140,
      medical_kit: 95,
      eco_bottle: 210,
      cardboard_boxes: 340,
      barcoded_labels: 890,
      shipping_pallets: 12
    };

    // System Log Queue
    this.logs = [];

    // Chart Data (Throughput by Hour)
    this.throughputHistory = [22, 28, 25, 34, 30, 42, 38, 45, 41, 48, 52, 45];
    
    // Conveyor Canvas Reference
    this.canvas = null;
    this.ctx = null;
    this.animationFrameId = null;
    this.lastTime = 0;
    this.spawnTimer = 0;
    
    // Laser and machinery visual states
    this.laserY = 0;
    this.laserDirection = 1;
    this.sealerPressY = 0;
    this.sealerPressState = 'idle'; // idle, pressing, releasing
    this.armAngle = 0;
    this.armState = 'idle'; // idle, grabbing, depositing
    this.armTargetX = 0;
    this.armTargetY = 0;
  }

  init() {
    // Set up canvas references
    this.canvas = document.getElementById('conveyorCanvas');
    if (this.canvas) {
      this.ctx = this.canvas.getContext('2d');
      this.resizeCanvas();
      window.addEventListener('resize', () => this.resizeCanvas());
    }

    // Set up tab events
    const tabButtons = document.querySelectorAll('.nav-item button');
    tabButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tabName = btn.getAttribute('data-tab');
        this.switchTab(tabName);
      });
    });

    // Control panel event listeners
    const speedSlider = document.getElementById('speedSlider');
    if (speedSlider) {
      speedSlider.addEventListener('input', (e) => {
        this.speed = parseInt(e.target.value);
        document.getElementById('speedValue').innerText = `${this.speed}x`;
        this.addLog('SYSTEM', `Conveyor speed adjusted to ${this.speed}x`);
      });
    }

    const defectSlider = document.getElementById('defectSlider');
    if (defectSlider) {
      defectSlider.addEventListener('input', (e) => {
        this.defectRate = parseFloat(e.target.value) / 100;
        document.getElementById('defectValue').innerText = `${e.target.value}%`;
        this.addLog('SYSTEM', `Defect tolerance rate set to ${e.target.value}%`);
      });
    }

    const productSelector = document.getElementById('productSelector');
    if (productSelector) {
      productSelector.addEventListener('change', (e) => {
        this.currentProductType = e.target.value;
        this.addLog('SYSTEM', `Production changed to product line: ${this.products[this.currentProductType].name}`);
      });
    }

    // UI Buttons
    document.getElementById('btnStart').addEventListener('click', () => this.startSystem());
    document.getElementById('btnStop').addEventListener('click', () => this.stopSystem());
    document.getElementById('btnEStop').addEventListener('click', () => this.emergencyStop());
    document.getElementById('btnClearLogs').addEventListener('click', () => this.clearLogs());

    // Maintenance & inventory refill buttons (Delegated event listening)
    document.addEventListener('click', (e) => {
      if (e.target.classList.contains('btn-refill')) {
        const itemType = e.target.getAttribute('data-refill');
        this.refillInventory(itemType);
      }
      if (e.target.classList.contains('btn-maintain')) {
        const machineKey = e.target.getAttribute('data-machine');
        this.performMaintenance(machineKey);
      }
    });

    // Initial load logs
    this.addLog('SYSTEM', 'ApexFlow Command Center initializing...');
    this.addLog('SYSTEM', 'Conveyor belt calibration complete.');
    this.addLog('SYSTEM', 'Diagnostics nodes online. Status: Nominal.');
    this.addLog('SYSTEM', 'Line active. Awaiting products...');

    // Draw initial SVG chart
    this.renderThroughputChart();

    // Start Simulation Loops
    this.isRunning = true;
    this.lastTime = performance.now();
    this.loop(this.lastTime);

    // Dynamic stats and telemetry updates (every second)
    setInterval(() => this.updateTelemetry(), 1000);
  }

  resizeCanvas() {
    if (!this.canvas) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.canvas.width = rect.width;
    this.canvas.height = 380; // Fixed canvas height in arena
  }

  switchTab(tabId) {
    // Update active class on buttons
    document.querySelectorAll('.nav-item').forEach(li => {
      const button = li.querySelector('button');
      if (button.getAttribute('data-tab') === tabId) {
        li.classList.add('active');
      } else {
        li.classList.remove('active');
      }
    });

    // Update active class on tab contents
    document.querySelectorAll('.tab-content').forEach(content => {
      if (content.id === `${tabId}Tab`) {
        content.classList.add('active');
        if (tabId === 'dashboard') {
          this.resizeCanvas(); // Make sure canvas layout is adjusted
        }
      } else {
        content.classList.remove('active');
      }
    });
  }

  // LOG SYSTEM
  addLog(tag, message, type = 'normal') {
    const timestamp = new Date().toLocaleTimeString();
    this.logs.unshift({ timestamp, tag, message, type });
    
    // Keep max 50 logs
    if (this.logs.length > 50) {
      this.logs.pop();
    }
    this.renderLogs();
  }

  clearLogs() {
    this.logs = [];
    this.renderLogs();
    this.addLog('SYSTEM', 'Event console cleared.');
  }

  renderLogs() {
    const logScreen = document.getElementById('logScreen');
    if (!logScreen) return;
    
    logScreen.innerHTML = '';
    this.logs.forEach(log => {
      const logDiv = document.createElement('div');
      logDiv.className = `log-entry`;
      
      let tagClass = '';
      if (log.type === 'alert') tagClass = 'alert';
      else if (log.type === 'warning') tagClass = 'warning';

      logDiv.innerHTML = `
        <span class="log-timestamp">[${log.timestamp}]</span>
        <span class="log-tag ${tagClass}">${log.tag}</span>
        <span class="log-message">${log.message}</span>
      `;
      logScreen.appendChild(logDiv);
    });
  }

  // CONTROLS
  startSystem() {
    if (this.isRunning) return;
    this.isRunning = true;
    document.getElementById('globalStatusDot').className = 'status-dot-core';
    document.getElementById('globalStatusText').innerText = 'OPERATIONAL';
    document.getElementById('terminalStatusDot').className = 'terminal-status-dot';
    document.getElementById('btnEStop').classList.remove('flashing');
    
    this.addLog('SYSTEM', 'Resuming assembly line operations.');
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  stopSystem() {
    if (!this.isRunning) return;
    this.isRunning = false;
    cancelAnimationFrame(this.animationFrameId);
    
    document.getElementById('globalStatusDot').className = 'status-dot-core';
    document.getElementById('globalStatusDot').style.backgroundColor = 'var(--color-amber)';
    document.getElementById('globalStatusText').innerText = 'PAUSED';
    document.getElementById('terminalStatusDot').className = 'terminal-status-dot stopped';
    this.addLog('SYSTEM', 'Conveyor belt operation paused by control panel.', 'warning');
  }

  emergencyStop() {
    this.isRunning = false;
    cancelAnimationFrame(this.animationFrameId);
    
    document.getElementById('globalStatusDot').className = 'status-dot-core';
    document.getElementById('globalStatusDot').style.backgroundColor = 'var(--color-red)';
    document.getElementById('globalStatusText').innerText = 'EMERGENCY STOP';
    document.getElementById('terminalStatusDot').className = 'terminal-status-dot stopped';
    document.getElementById('btnEStop').classList.add('flashing');
    
    // Put machinery in alert
    for (const key in this.machinery) {
      this.machinery[key].status = 'emergency_stop';
    }
    this.updateDiagnosticsUI();

    this.addLog('E-STOP', 'CRITICAL: EMERGENCY STOP PRESSED! System halt, conveyors offline, high voltage relays open!', 'alert');
  }

  refillInventory(itemKey) {
    const refillAmount = itemKey === 'shipping_pallets' ? 10 : 250;
    this.inventory[itemKey] += refillAmount;
    this.addLog('INVENTORY', `Restocked ${refillAmount} units of ${itemKey.replace('_', ' ')}.`);
    this.updateInventoryUI();
  }

  performMaintenance(machineKey) {
    if (this.machinery[machineKey]) {
      this.machinery[machineKey].status = 'nominal';
      this.machinery[machineKey].temp = Math.max(30, this.machinery[machineKey].temp - 25);
      this.machinery[machineKey].vibration = 0.05;
      this.machinery[machineKey].load = 30;
      this.addLog('MAINTENANCE', `Completed technical servicing on ${this.machinery[machineKey].name}. Parameters recalibrated.`);
      this.updateDiagnosticsUI();
    }
  }

  // SIMULATION PHYSICS & RENDERING
  loop(timestamp) {
    if (!this.isRunning) return;

    const delta = (timestamp - this.lastTime) / 1000;
    this.lastTime = timestamp;

    this.updateSimulation(delta);
    this.drawSimulation();

    this.animationFrameId = requestAnimationFrame((t) => this.loop(t));
  }

  updateSimulation(delta) {
    // Generate new item based on conveyor speed
    const baseInterval = 2.5; // seconds
    const interval = baseInterval / this.speed;
    this.spawnTimer += delta;

    if (this.spawnTimer >= interval) {
      this.spawnTimer = 0;
      this.spawnItem();
    }

    // Update laser line position
    this.laserY += delta * 70 * this.laserDirection;
    if (this.laserY > 70) {
      this.laserY = 70;
      this.laserDirection = -1;
    } else if (this.laserY < -10) {
      this.laserY = -10;
      this.laserDirection = 1;
    }

    // Sealer cartoner press animation
    if (this.sealerPressState === 'pressing') {
      this.sealerPressY += delta * 120;
      if (this.sealerPressY >= 25) {
        this.sealerPressY = 25;
        this.sealerPressState = 'releasing';
      }
    } else if (this.sealerPressState === 'releasing') {
      this.sealerPressY -= delta * 80;
      if (this.sealerPressY <= 0) {
        this.sealerPressY = 0;
        this.sealerPressState = 'idle';
      }
    }

    // Palletizer Arm angle animation
    if (this.armState === 'grabbing') {
      this.armAngle += delta * 2;
      if (this.armAngle >= Math.PI / 4) {
        this.armAngle = Math.PI / 4;
        this.armState = 'depositing';
      }
    } else if (this.armState === 'depositing') {
      this.armAngle -= delta * 2;
      if (this.armAngle <= 0) {
        this.armAngle = 0;
        this.armState = 'idle';
      }
    }

    // Update items
    const beltSpeed = 100 * this.speed; // pixels per second
    const width = this.canvas ? this.canvas.width : 900;

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      
      if (item.stage === 'recycling') {
        // Move item down into waste bin
        item.y += delta * 150;
        item.opacity -= delta * 3;
        if (item.y > 350 || item.opacity <= 0) {
          this.items.splice(i, 1);
        }
        continue;
      }

      if (item.stage === 'stacking') {
        // Stacking animation - move towards pallet stack
        item.x += (width - 110 - item.x) * delta * 5;
        item.y += (240 - item.y) * delta * 5;
        item.opacity -= delta * 2;
        if (item.opacity <= 0 || Math.abs(item.x - (width - 110)) < 5) {
          this.items.splice(i, 1);
          this.stats.passedItems++;
          this.stats.totalItems++;
          
          if (this.stats.passedItems % 10 === 0) {
            this.stats.palletsFilled++;
            this.inventory.shipping_pallets = Math.max(0, this.inventory.shipping_pallets - 1);
            this.addLog('SYSTEM', `Shipping Pallet #${2040 + this.stats.palletsFilled} fully loaded. Dispatched to outbound bay.`);
            this.updateInventoryUI();
          }
        }
        continue;
      }

      // Standard movement along the belt
      item.x += beltSpeed * delta;

      // Station Logic
      // 1. QA Scanner Check (X is around 260px)
      if (item.x >= 230 && item.x <= 270 && !item.scanned) {
        item.scanned = true;
        // Verify scanning materials
        if (this.inventory.barcoded_labels > 0) {
          this.inventory.barcoded_labels--;
          this.updateInventoryUI();
        } else {
          this.addLog('WARNING', 'Barcode printing stock is empty!', 'warning');
        }

        // Random defect selector based on defect rate
        if (Math.random() < this.defectRate) {
          item.isDefect = true;
          this.machinery.scanner.status = 'warning';
          this.addLog('QA SCANNER', `Defected Product detected! ID: #${item.id}. Rejecting to bin.`, 'alert');
        } else {
          item.isDefect = false;
          this.machinery.scanner.status = 'nominal';
        }
      }

      // 2. Reject gate for QA defect items (X is around 340px)
      if (item.x >= 320 && item.isDefect && item.stage !== 'recycling') {
        item.stage = 'recycling';
        this.stats.defectedItems++;
        this.stats.totalItems++;
        this.addLog('SORTING', `Sorting valve actuated. Item #${item.id} routed to reject bin.`);
      }

      // 3. Cartoner & Sealer Station (X is around 530px)
      if (item.x >= 490 && item.x <= 520 && item.stage === 'raw') {
        // Trigger hydraulic press animation
        if (this.sealerPressState === 'idle') {
          this.sealerPressState = 'pressing';
          this.sealerPressY = 0;
        }
        
        if (this.inventory.cardboard_boxes > 0) {
          this.inventory.cardboard_boxes--;
          this.updateInventoryUI();
        } else {
          this.addLog('WARNING', 'Cardboard box materials empty! Items packaging as unboxed.', 'warning');
        }

        item.stage = 'packed';
        this.addLog('PACKAGING', `Item #${item.id} sealed inside cardboard unit.`);
      }

      // 4. Stacking arm grab (X is around 760px)
      if (item.x >= 730 && item.stage === 'packed') {
        item.stage = 'stacking';
        this.armState = 'grabbing';
      }

      // Clean up bounds checking
      if (item.x > width + 100) {
        this.items.splice(i, 1);
      }
    }
  }

  spawnItem() {
    const width = this.canvas ? this.canvas.width : 900;
    
    // Check product source supply
    if (this.inventory[this.currentProductType] <= 0) {
      this.addLog('WARNING', `Assembly halted: raw parts for ${this.products[this.currentProductType].name} depleted!`, 'warning');
      this.machinery.dispenser.status = 'warning';
      return;
    }
    
    this.inventory[this.currentProductType]--;
    this.updateInventoryUI();
    this.machinery.dispenser.status = 'nominal';

    this.itemIdCounter++;
    const specs = this.products[this.currentProductType];
    this.items.push({
      id: this.itemIdCounter,
      type: this.currentProductType,
      x: 0,
      y: 190,
      width: specs.width,
      height: specs.height,
      color: specs.color,
      scanned: false,
      isDefect: false,
      stage: 'raw', // raw, packed, stacking, recycling
      opacity: 1
    });

    this.addLog('ASSEMBLY', `Assembled component #${this.itemIdCounter} fed to conveyor.`);
  }

  drawSimulation() {
    if (!this.canvas || !this.ctx) return;

    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Clear Screen
    ctx.fillStyle = '#04060c';
    ctx.fillRect(0, 0, w, h);

    // Draw Grid Lines (Industrial theme)
    ctx.strokeStyle = 'rgba(0, 242, 254, 0.02)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // 1. Conveyor Belt Track
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 210, w - 120, 24);
    
    // Conveyor rollers
    ctx.fillStyle = '#475569';
    for (let rx = 20; rx < w - 120; rx += 50) {
      ctx.beginPath();
      ctx.arc(rx, 222, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();
      
      // Moving dots inside rollers
      ctx.fillStyle = '#94a3b8';
      const angle = (performance.now() / 100 * this.speed) % (Math.PI * 2);
      ctx.beginPath();
      ctx.arc(rx + Math.cos(angle) * 5, 222 + Math.sin(angle) * 5, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#475569';
    }

    // 2. STATIONS STYLING
    
    // Station A: Raw item dispenser (Left)
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(10, 80, 80, 110);
    ctx.strokeStyle = 'rgba(0, 242, 254, 0.3)';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 80, 80, 110);
    
    // Glowing active state on hopper
    ctx.fillStyle = this.machinery.dispenser.status === 'nominal' ? 'rgba(57, 255, 20, 0.2)' : 'rgba(239, 68, 68, 0.2)';
    ctx.fillRect(20, 160, 60, 20);
    ctx.font = '10px Orbitron';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('DISPENSE', 22, 110);

    // Station B: QA scanner structure (x = 220px to 280px)
    ctx.fillStyle = '#334155';
    ctx.fillRect(230, 90, 40, 60);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(240, 140, 20, 15);
    
    // Laser pointer line
    ctx.strokeStyle = '#00f2fe';
    ctx.lineWidth = 2.5;
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#00f2fe';
    ctx.beginPath();
    ctx.moveTo(250, 150);
    ctx.lineTo(250, 210 + this.laserY);
    ctx.stroke();
    ctx.shadowBlur = 0; // Reset shadow

    // Red reject waste bin (x = 320 to 380px, below conveyor)
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(320, 270, 70, 50);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(320, 270, 70, 50);
    ctx.fillStyle = '#f87171';
    ctx.font = '10px Orbitron';
    ctx.fillText('REJECTS', 330, 290);
    ctx.fillText(`QTY: ${this.stats.defectedItems}`, 330, 305);

    // Station C: Thermal Cartoning Press (x = 480px to 550px)
    ctx.fillStyle = '#334155';
    ctx.fillRect(490, 50, 60, 120);
    ctx.strokeStyle = 'rgba(0, 242, 254, 0.2)';
    ctx.strokeRect(490, 50, 60, 120);
    
    // The pressing piston
    ctx.fillStyle = '#64748b';
    ctx.fillRect(510, 130 + this.sealerPressY, 20, 40);
    ctx.fillStyle = '#ffb300';
    ctx.fillRect(500, 170 + this.sealerPressY, 40, 10); // Heat plate

    // Station D: Palletizer Arm (Right, x = 740px to 800px)
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(750, 120, 50, 90);
    
    // Rotating joints
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(775, 140, 15, 0, Math.PI * 2);
    ctx.fill();
    
    // Drawing robot arm
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(775, 140);
    const armEndX = 775 - Math.sin(this.armAngle) * 60;
    const armEndY = 140 + Math.cos(this.armAngle) * 60;
    ctx.lineTo(armEndX, armEndY);
    ctx.stroke();

    // Joint grabber
    ctx.fillStyle = '#334155';
    ctx.fillRect(armEndX - 10, armEndY, 20, 8);

    // Stacking shipping crate pallet (Extreme Right)
    ctx.fillStyle = '#78350f';
    ctx.fillRect(w - 140, 260, 100, 15); // Wooden base
    
    // Boxes Stack display inside shipping crate
    ctx.fillStyle = '#d97706';
    const numPacked = this.stats.passedItems % 10;
    for (let b = 0; b < numPacked; b++) {
      const bx = w - 135 + (b % 3) * 30;
      const by = 230 - Math.floor(b / 3) * 25;
      ctx.fillRect(bx, by, 25, 20);
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, 25, 20);
    }
    
    ctx.fillStyle = '#f8fafc';
    ctx.font = '10px Orbitron';
    ctx.fillText(`PALLET STOCK: ${this.stats.palletsFilled}`, w - 135, 295);

    // 3. DRAW PRODUCTS
    this.items.forEach(item => {
      ctx.save();
      ctx.globalAlpha = item.opacity;

      if (item.stage === 'raw') {
        // Draw raw item
        ctx.fillStyle = item.color;
        ctx.fillRect(item.x, item.y, item.width, item.height);
        // Highlight interior structure
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(item.x + 5, item.y + 5, item.width - 10, item.height - 10);
        
        // ID text
        ctx.fillStyle = '#ffffff';
        ctx.font = '8px Orbitron';
        ctx.fillText(`#${item.id}`, item.x + 6, item.y + item.height - 6);
      } else if (item.stage === 'packed' || item.stage === 'stacking') {
        // Draw wrapped cardboard box
        ctx.fillStyle = '#b45309'; // Cardboard brown
        ctx.fillRect(item.x, item.y, item.width + 4, item.height + 4);
        
        // Box seams/tapes
        ctx.fillStyle = '#78350f';
        ctx.fillRect(item.x + (item.width / 2) - 1, item.y, 4, item.height + 4);
        ctx.fillRect(item.x, item.y + (item.height / 2) - 1, item.width + 4, 4);

        // Holographic shipping tag
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(item.x + 4, item.y + 4, 10, 8);
        ctx.fillStyle = '#020617';
        ctx.fillRect(item.x + 5, item.y + 5, 8, 2);
      } else if (item.stage === 'recycling') {
        // Falling defect product
        ctx.fillStyle = item.color;
        ctx.fillRect(item.x, item.y, item.width, item.height);
        
        // Defect red alert stamp
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(item.x + 2, item.y + 2);
        ctx.lineTo(item.x + item.width - 2, item.y + item.height - 2);
        ctx.moveTo(item.x + item.width - 2, item.y + 2);
        ctx.lineTo(item.x + 2, item.y + item.height - 2);
        ctx.stroke();
      }

      ctx.restore();
    });
  }

  // TELEMETRY LOGIC
  updateTelemetry() {
    if (!this.isRunning) return;

    this.stats.uptimeSeconds++;
    
    // Simulate machinery telemetry oscillations (to look organic)
    for (const key in this.machinery) {
      const node = this.machinery[key];
      if (node.status === 'emergency_stop') continue;

      // Fluctuations based on speed
      const heatingFactor = this.speed * 0.4;
      const wearFactor = this.speed * 0.05;

      if (key === 'sealer') {
        // Thermal sealer naturally runs hot
        node.temp = parseFloat((175 + Math.sin(performance.now() / 1500) * 8 + heatingFactor * 4).toFixed(1));
      } else {
        node.temp = parseFloat((32 + Math.sin(performance.now() / 2000) * 3 + heatingFactor * 5).toFixed(1));
      }

      node.vibration = parseFloat((0.08 + Math.cos(performance.now() / 1000) * 0.03 + wearFactor).toFixed(2));
      node.load = Math.min(100, Math.floor(25 + Math.sin(performance.now() / 3000) * 10 + (this.speed * 8)));

      // Alert boundary checks
      if (node.temp > node.tempMax || node.vibration > node.vibrationMax) {
        node.status = 'warning';
        if (Math.random() < 0.05) {
          this.addLog('TELEMETRY', `Threshold alert! Node ${node.code} (${node.name}) thermal critical.`, 'warning');
        }
      } else {
        node.status = 'nominal';
      }
    }

    // Recalculate production rate & OEE
    const currentRate = Math.round(this.products[this.currentProductType].baseRate * (this.speed / 2));
    this.stats.productionRate = this.isRunning ? currentRate : 0;
    
    const lossFromDefects = this.stats.totalItems > 0 ? (this.stats.defectedItems / this.stats.totalItems) * 100 : 0;
    const finalOEE = Math.max(72.0, (100 - lossFromDefects - (6 - this.speed) * 0.8)).toFixed(1);
    this.stats.efficiency = parseFloat(finalOEE);

    // Update hourly throughput chart list periodically
    if (this.stats.uptimeSeconds % 8 === 0) {
      this.throughputHistory.shift();
      this.throughputHistory.push(Math.round(currentRate * 0.8 + (Math.random() * 8)));
      this.renderThroughputChart();
    }

    // Refresh UI Components
    this.updateStatsUI();
    this.updateDiagnosticsUI();
  }

  // UI RENDERERS
  updateStatsUI() {
    // Top headers
    document.getElementById('headerOEE').innerText = `${this.stats.efficiency}%`;
    document.getElementById('headerOutput').innerText = this.stats.passedItems;
    document.getElementById('headerDefects').innerText = `${this.stats.defectedItems} pcs`;
    
    // Tab metrics card values
    const oeeNode = document.getElementById('statOEE');
    if (oeeNode) oeeNode.innerText = `${this.stats.efficiency}%`;
    
    const rateNode = document.getElementById('statRate');
    if (rateNode) rateNode.innerText = `${this.stats.productionRate} /m`;

    const processedNode = document.getElementById('statProcessed');
    if (processedNode) processedNode.innerText = this.stats.passedItems;

    const rejectsNode = document.getElementById('statRejects');
    if (rejectsNode) rejectsNode.innerText = this.stats.defectedItems;

    // Direct dashboard stats counters if exists
    const oeeRing = document.getElementById('statOEERing');
    if (oeeRing) {
      if (this.stats.efficiency < 85) {
        oeeRing.style.color = 'var(--color-amber)';
      } else {
        oeeRing.style.color = 'var(--color-teal)';
      }
    }
  }

  updateDiagnosticsUI() {
    const diagGrid = document.getElementById('machineryGrid');
    if (!diagGrid) return;

    diagGrid.innerHTML = '';
    for (const key in this.machinery) {
      const node = this.machinery[key];
      const isCritical = node.status === 'warning';
      const isEstop = node.status === 'emergency_stop';
      
      const badgeClass = isCritical ? 'machine-badge alerting' : (isEstop ? 'machine-badge alerting' : 'machine-badge');
      const badgeLabel = isEstop ? 'HALTED' : (isCritical ? 'ALERT' : 'ACTIVE');
      
      // Determine temperatures progress fill percentage
      const tempPct = Math.min(100, Math.round((node.temp / node.tempMax) * 100));
      const tempColorClass = tempPct > 85 ? 'danger' : (tempPct > 65 ? 'warning' : '');

      const vibPct = Math.min(100, Math.round((node.vibration / node.vibrationMax) * 100));
      const vibColorClass = vibPct > 85 ? 'danger' : (vibPct > 65 ? 'warning' : '');

      const card = document.createElement('div');
      card.className = 'machine-diagnostic-card';
      card.innerHTML = `
        <div class="machine-diag-header">
          <div class="machine-name-container">
            <span class="machine-title">${node.name}</span>
            <span class="machine-subtitle">NODE: ${node.code}</span>
          </div>
          <span class="${badgeClass}">${badgeLabel}</span>
        </div>
        
        <div class="machine-telemetry-block">
          <div class="diag-stat-row">
            <span class="diag-stat-label">Core Temperature</span>
            <span class="diag-stat-value">${node.temp} °C / ${node.tempMax} °C</span>
          </div>
          <div class="diag-progress-track">
            <div class="diag-progress-fill ${tempColorClass}" style="width: ${tempPct}%"></div>
          </div>

          <div class="diag-stat-row" style="margin-top: 8px;">
            <span class="diag-stat-label">Structural Vibration</span>
            <span class="diag-stat-value">${node.vibration} mm/s</span>
          </div>
          <div class="diag-progress-track">
            <div class="diag-progress-fill ${vibColorClass}" style="width: ${vibPct}%"></div>
          </div>

          <div class="diag-stat-row" style="margin-top: 8px;">
            <span class="diag-stat-label">Power Load</span>
            <span class="diag-stat-value">${node.load}%</span>
          </div>
          <div class="diag-progress-track">
            <div class="diag-progress-fill" style="width: ${node.load}%; background: var(--color-purple);"></div>
          </div>
        </div>

        <div class="machine-footer-action" style="display: flex; gap: 8px;">
          <button class="btn btn-secondary btn-maintain" data-machine="${key}" style="flex: 1; font-size: 0.75rem; padding: 6px 12px;">
            Calibrate & Maintain
          </button>
          <button class="btn-ask-ai" data-machine-ai="${key}">
            🤖 Ask AI
          </button>
        </div>
      `;
      diagGrid.appendChild(card);
    }
  }

  updateInventoryUI() {
    const tableBody = document.getElementById('inventoryTableBody');
    if (!tableBody) return;

    const data = [
      { key: 'smart_device', name: 'Smart Controller X1 Components', category: 'Raw Materials', val: this.inventory.smart_device, max: 500 },
      { key: 'medical_kit', name: 'Bio-Diagnostic Kit Components', category: 'Raw Materials', val: this.inventory.medical_kit, max: 500 },
      { key: 'eco_bottle', name: 'HydroFlow Bottle Components', category: 'Raw Materials', val: this.inventory.eco_bottle, max: 500 },
      { key: 'cardboard_boxes', name: 'Folded Cartoning Envelopes', category: 'Packaging', val: this.inventory.cardboard_boxes, max: 1000 },
      { key: 'barcoded_labels', name: 'Adhesive QA Barcode Labels', category: 'Packaging', val: this.inventory.barcoded_labels, max: 2000 },
      { key: 'shipping_pallets', name: 'Heavy Duty Wooden Pallets', category: 'Logistics', val: this.inventory.shipping_pallets, max: 50 }
    ];

    tableBody.innerHTML = '';
    data.forEach(item => {
      const percentage = Math.round((item.val / item.max) * 100);
      
      let statusLabel = 'In Stock';
      let statusClass = 'in-stock';
      let progressColor = 'var(--color-teal)';
      
      if (percentage <= 0) {
        statusLabel = 'DEPLETED';
        statusClass = 'out-of-stock';
        progressColor = 'var(--color-red)';
      } else if (percentage < 25) {
        statusLabel = 'LOW STOCK';
        statusClass = 'low-stock';
        progressColor = 'var(--color-amber)';
      }

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div style="font-weight: 600; color: var(--text-primary);">${item.name}</div>
          <div style="font-size: 0.75rem; color: var(--text-secondary);">${item.category}</div>
        </td>
        <td>
          <span class="stock-status-pill ${statusClass}">${statusLabel}</span>
        </td>
        <td style="font-family: var(--font-lcd);">
          ${item.val} / ${item.max}
        </td>
        <td>
          <div class="inventory-progress-bar-container">
            <div class="inventory-progress-fill" style="width: ${percentage}%; background-color: ${progressColor};"></div>
          </div>
          <span style="font-size: 0.8rem; color: var(--text-secondary);">${percentage}%</span>
        </td>
        <td>
          <button class="btn btn-secondary btn-refill" data-refill="${item.key}" style="font-size: 0.75rem; padding: 4px 10px;">
            Order Supply
          </button>
        </td>
      `;
      tableBody.appendChild(tr);
    });
  }

  renderThroughputChart() {
    const chartContainer = document.getElementById('throughputChart');
    if (!chartContainer) return;

    chartContainer.innerHTML = '';
    const maxVal = Math.max(...this.throughputHistory, 50);

    this.throughputHistory.forEach((val, idx) => {
      const heightPercentage = Math.round((val / maxVal) * 100);
      
      // Create bar wrappers
      const barWrapper = document.createElement('div');
      barWrapper.className = 'chart-bar-wrapper';
      
      // Label for hours (simulated relative offset -12h, -11h...)
      const offsetHour = idx - 11;
      const labelText = offsetHour === 0 ? 'Now' : `${offsetHour}h`;

      barWrapper.innerHTML = `
        <div class="chart-bar" style="height: ${heightPercentage}%">
          <div class="chart-bar-tooltip">${val} units</div>
        </div>
        <span class="chart-label">${labelText}</span>
      `;
      
      chartContainer.appendChild(barWrapper);
    });
  }

  // Generate a telemetry snapshot for AI context
  getSystemSnapshot() {
    const defectPct = this.stats.totalItems > 0
      ? ((this.stats.defectedItems / this.stats.totalItems) * 100).toFixed(2)
      : '0.00';

    let machineryReport = '';
    for (const key in this.machinery) {
      const m = this.machinery[key];
      machineryReport += `\n  - ${m.name} (${m.code}): Status=${m.status}, Temp=${m.temp}°C/${m.tempMax}°C, Vibration=${m.vibration}mm/s/${m.vibrationMax}mm/s, Load=${m.load}%`;
    }

    return `
=== LIVE TELEMETRY SNAPSHOT ===
Timestamp: ${new Date().toLocaleString()}
System Status: ${this.isRunning ? 'RUNNING' : 'STOPPED'}
Conveyor Speed: ${this.speed}x
Active Product Line: ${this.products[this.currentProductType].name}
Configured Defect Rate: ${(this.defectRate * 100).toFixed(1)}%

Production Metrics:
  - Total Items Processed: ${this.stats.totalItems}
  - Successfully Packed: ${this.stats.passedItems}
  - Defected & Rejected: ${this.stats.defectedItems} (${defectPct}%)
  - Pallets Filled: ${this.stats.palletsFilled}
  - Current Production Rate: ${this.stats.productionRate} units/min
  - Overall Equipment Effectiveness (OEE): ${this.stats.efficiency}%
  - Uptime: ${Math.floor(this.stats.uptimeSeconds / 60)}m ${this.stats.uptimeSeconds % 60}s

Machinery Diagnostics:${machineryReport}

Inventory Levels:
  - Smart Controller X1 Components: ${this.inventory.smart_device} / 500
  - Bio-Diagnostic Kit Components: ${this.inventory.medical_kit} / 500
  - HydroFlow Bottle Components: ${this.inventory.eco_bottle} / 500
  - Cardboard Boxes: ${this.inventory.cardboard_boxes} / 1000
  - Barcode Labels: ${this.inventory.barcoded_labels} / 2000
  - Shipping Pallets: ${this.inventory.shipping_pallets} / 50

Throughput History (last 12 intervals): ${this.throughputHistory.join(', ')} units
=== END SNAPSHOT ===`;
  }
}

// ===== GEMINI AI COPILOT =====
class GeminiCopilot {
  constructor(engine) {
    this.engine = engine;
    this.apiKey = 'AQ.Ab8RN6INMD7JJaUfwd_RBKdUepXsRMqulQOQmPZKRoq3M1F8-A';
    this.apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite:generateContent?key=${this.apiKey}`;
    this.conversationHistory = [];
    this.isProcessing = false;

    // Thresholds for auto AI triggers
    this.lastAutoDefectCheck = 0;
    this.lastAutoMachineryCheck = 0;
    this.autoInsightCooldown = 30; // seconds between auto insights
    this.insightCount = 0;

    this.systemPrompt = `You are the AI Operations Copilot for "ApexFlow", an industrial manufacturing and packing line command center. You are embedded directly inside the plant's real-time SCADA/MES dashboard.

Your role:
- You are a senior manufacturing engineer AI analyst.
- You have LIVE access to all telemetry: conveyor speed, production rates, OEE, defect rates, machinery diagnostics (temperature, vibration, load), inventory levels, and throughput history.
- You give actionable, specific advice using the ACTUAL numbers from the telemetry snapshot.
- You speak with professional authority but are concise and clear.
- Use bullet points and structured formatting for reports.
- When analyzing defects, consider root causes like: calibration drift, material inconsistency, sensor noise, thermal expansion, vibration coupling.
- For predictive maintenance, use the temperature/vibration trends vs. max thresholds.
- For inventory, calculate burn rates from production rate and warn about upcoming shortages.
- Always reference specific machine codes (e.g., FEED-01, SCAN-04) and real values.
- If asked for a shift report, produce a professional structured summary with sections.
- Keep responses focused and avoid unnecessary filler. Be the expert the operator trusts.`;
  }

  init() {
    // Copilot send button
    const sendBtn = document.getElementById('btnCopilotSend');
    const inputField = document.getElementById('copilotInput');

    if (sendBtn) {
      sendBtn.addEventListener('click', () => this.handleUserMessage());
    }

    if (inputField) {
      inputField.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.handleUserMessage();
        }
      });
    }

    // Quick action buttons
    document.querySelectorAll('.copilot-quick-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const prompt = btn.getAttribute('data-prompt');
        if (prompt) {
          document.getElementById('copilotInput').value = prompt;
          this.handleUserMessage();
        }
      });
    });

    // Ask AI buttons on machinery cards (delegated)
    document.addEventListener('click', (e) => {
      if (e.target.classList.contains('btn-ask-ai')) {
        const machineKey = e.target.getAttribute('data-machine-ai');
        if (machineKey && this.engine.machinery[machineKey]) {
          this.askAIAboutMachine(machineKey);
        }
      }
    });

    // Periodic auto-analysis
    setInterval(() => this.checkAutoInsights(), 5000);
  }

  async handleUserMessage() {
    const input = document.getElementById('copilotInput');
    const message = input.value.trim();
    if (!message || this.isProcessing) return;

    input.value = '';
    this.appendMessage('user', 'Operator', message);
    await this.sendToGemini(message);
  }

  async askAIAboutMachine(machineKey) {
    const m = this.engine.machinery[machineKey];
    const prompt = `Perform a detailed diagnostic analysis on machine "${m.name}" (Node: ${m.code}).
Current readings: Temperature=${m.temp}°C (max safe: ${m.tempMax}°C), Vibration=${m.vibration}mm/s (max safe: ${m.vibrationMax}mm/s), Power Load=${m.load}%, Status=${m.status}.
Is this machine healthy? What's the risk of failure? What maintenance do you recommend and when?`;

    // Switch to copilot tab
    this.engine.switchTab('copilot');
    this.appendMessage('user', 'Operator', `🔧 Requesting AI diagnostic for: ${m.name} (${m.code})`);
    await this.sendToGemini(prompt);
  }

  async sendToGemini(userMessage) {
    this.isProcessing = true;
    this.showTypingIndicator();

    // Build the full context with live telemetry
    const snapshot = this.engine.getSystemSnapshot();
    
    // Build conversation contents for the API
    const contents = [];
    
    // Add conversation history (last 6 exchanges max)
    const recentHistory = this.conversationHistory.slice(-12);
    recentHistory.forEach(msg => {
      contents.push({
        role: msg.role,
        parts: [{ text: msg.text }]
      });
    });

    // Add the current user message with telemetry context
    const contextualMessage = `${userMessage}\n\n--- CURRENT SYSTEM TELEMETRY ---\n${snapshot}`;
    contents.push({
      role: 'user',
      parts: [{ text: contextualMessage }]
    });

    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: this.systemPrompt }]
          },
          contents: contents,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 1200,
            topP: 0.9
          }
        })
      });

      this.removeTypingIndicator();

      if (!response.ok) {
        const errorBody = await response.text();
        console.error('Gemini API error:', response.status, errorBody);
        this.appendMessage('ai', 'Gemini Operations Analyst', `⚠️ API Error (${response.status}): Unable to reach Gemini. Check your API key or network connectivity.\n\nDetails: ${errorBody.substring(0, 200)}`);
        this.isProcessing = false;
        return;
      }

      const data = await response.json();
      const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';

      // Store in conversation history
      this.conversationHistory.push({ role: 'user', text: userMessage });
      this.conversationHistory.push({ role: 'model', text: aiText });

      this.appendMessage('ai', 'Gemini Operations Analyst', aiText);
      this.engine.addLog('AI COPILOT', `Analysis delivered. Topic: "${userMessage.substring(0, 50)}..."`);

    } catch (error) {
      this.removeTypingIndicator();
      console.error('Gemini fetch error:', error);
      this.appendMessage('ai', 'Gemini Operations Analyst', `⚠️ Connection error: ${error.message}. Ensure you have internet access.`);
    }

    this.isProcessing = false;
  }

  appendMessage(type, name, text) {
    const container = document.getElementById('copilotMessages');
    if (!container) return;

    const msgDiv = document.createElement('div');
    msgDiv.className = `copilot-msg ${type === 'user' ? 'user' : 'ai'}`;

    const avatarLabel = type === 'user' ? 'YOU' : 'AI';

    // Simple markdown-like formatting: **bold** and line breaks
    let formattedText = text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/^### (.*$)/gm, '<strong style="font-size: 1rem; color: var(--color-teal);">$1</strong>')
      .replace(/^## (.*$)/gm, '<strong style="font-size: 1.05rem; color: var(--color-teal);">$1</strong>')
      .replace(/^# (.*$)/gm, '<strong style="font-size: 1.1rem; color: var(--color-teal);">$1</strong>')
      .replace(/^- (.*$)/gm, '• $1')
      .replace(/\n/g, '<br>');

    msgDiv.innerHTML = `
      <div class="copilot-msg-avatar">${avatarLabel}</div>
      <div class="copilot-msg-body">
        <div class="copilot-msg-name">${name}</div>
        <div class="copilot-msg-text">${formattedText}</div>
      </div>
    `;

    container.appendChild(msgDiv);
    container.scrollTop = container.scrollHeight;
  }

  showTypingIndicator() {
    const container = document.getElementById('copilotMessages');
    if (!container) return;

    const typingDiv = document.createElement('div');
    typingDiv.className = 'copilot-msg ai';
    typingDiv.id = 'copilotTyping';
    typingDiv.innerHTML = `
      <div class="copilot-msg-avatar">AI</div>
      <div class="copilot-msg-body">
        <div class="copilot-msg-name">Gemini Operations Analyst</div>
        <div class="copilot-msg-text copilot-typing">
          <div class="copilot-typing-dot"></div>
          <div class="copilot-typing-dot"></div>
          <div class="copilot-typing-dot"></div>
        </div>
      </div>
    `;
    container.appendChild(typingDiv);
    container.scrollTop = container.scrollHeight;
  }

  removeTypingIndicator() {
    const typing = document.getElementById('copilotTyping');
    if (typing) typing.remove();
  }

  // ===== AUTO-TRIGGERED AI INSIGHTS =====
  async checkAutoInsights() {
    if (this.isProcessing || !this.engine.isRunning) return;
    
    const now = this.engine.stats.uptimeSeconds;

    // Auto-trigger 1: High defect rate detected
    if (this.engine.stats.totalItems > 20) {
      const defectPct = (this.engine.stats.defectedItems / this.engine.stats.totalItems) * 100;
      if (defectPct > 12 && (now - this.lastAutoDefectCheck) > this.autoInsightCooldown) {
        this.lastAutoDefectCheck = now;
        await this.generateAutoInsight(
          'defect_spike',
          `AUTOMATIC ANALYSIS: The defect rate has spiked to ${defectPct.toFixed(1)}% (${this.engine.stats.defectedItems} of ${this.engine.stats.totalItems} items). Quickly identify the top 2-3 most likely root causes given the current machinery telemetry, and recommend immediate corrective actions. Keep it under 100 words.`
        );
      }
    }

    // Auto-trigger 2: Machinery thermal alert
    for (const key in this.engine.machinery) {
      const m = this.engine.machinery[key];
      const tempRatio = m.temp / m.tempMax;
      if (tempRatio > 0.88 && m.status === 'warning' && (now - this.lastAutoMachineryCheck) > this.autoInsightCooldown) {
        this.lastAutoMachineryCheck = now;
        await this.generateAutoInsight(
          'thermal_alert',
          `AUTOMATIC ALERT: Machine "${m.name}" (${m.code}) is running at ${m.temp}°C which is ${(tempRatio * 100).toFixed(0)}% of its ${m.tempMax}°C safe limit. Vibration is ${m.vibration}mm/s. Predict the risk level and give 2 immediate actions. Keep it under 80 words.`
        );
        break; // Only one machinery alert per cycle
      }
    }

    // Auto-trigger 3: Inventory critical
    const criticalItems = [];
    const rate = this.engine.stats.productionRate || 1;
    for (const [itemKey, qty] of Object.entries(this.engine.inventory)) {
      if (itemKey === 'shipping_pallets' && qty <= 2) criticalItems.push({ name: itemKey, qty, minutesLeft: qty * 10 });
      else if (qty > 0 && qty < 30 && itemKey !== 'shipping_pallets') criticalItems.push({ name: itemKey, qty, minutesLeft: Math.round(qty / (rate / 60)) });
    }
    if (criticalItems.length > 0 && (now - this.lastAutoDefectCheck) > this.autoInsightCooldown * 2) {
      const itemList = criticalItems.map(c => `${c.name}: ${c.qty} remaining (~${c.minutesLeft}min)`).join(', ');
      await this.generateAutoInsight(
        'inventory_critical',
        `AUTOMATIC ALERT: Critical inventory levels detected: ${itemList}. At current production rate of ${rate} units/min, estimate when each will run out and recommend reorder priority. Keep it under 80 words.`
      );
    }
  }

  async generateAutoInsight(type, prompt) {
    const snapshot = this.engine.getSystemSnapshot();
    
    try {
      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: this.systemPrompt + '\n\nThis is an AUTOMATIC analysis triggered by the monitoring system. Be extremely concise and actionable. Do NOT use markdown headers. Use short bullet points.' }]
          },
          contents: [{
            role: 'user',
            parts: [{ text: prompt + '\n\n' + snapshot }]
          }],
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 400,
            topP: 0.85
          }
        })
      });

      if (!response.ok) return;

      const data = await response.json();
      const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!aiText) return;

      // Determine toast severity
      let severity = '';
      let icon = '🤖';
      let title = 'AI INSIGHT';

      if (type === 'defect_spike') {
        severity = 'warning';
        icon = '⚠️';
        title = 'DEFECT ANALYSIS';
      } else if (type === 'thermal_alert') {
        severity = 'critical';
        icon = '🔥';
        title = 'THERMAL ALERT';
      } else if (type === 'inventory_critical') {
        severity = 'warning';
        icon = '📦';
        title = 'INVENTORY ALERT';
      }

      // Show floating toast
      this.showToast(icon, title, aiText.substring(0, 250), severity);

      // Add to insights feed
      this.addInsightCard(icon, title, aiText);

      // Log in terminal
      this.engine.addLog('AI INSIGHT', `Auto-analysis: ${title} — ${aiText.substring(0, 80)}...`, type === 'thermal_alert' ? 'alert' : 'warning');

      this.insightCount++;

    } catch (error) {
      console.error('Auto-insight fetch error:', error);
    }
  }

  showToast(icon, title, text, severity = '') {
    const container = document.getElementById('aiToastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `ai-toast ${severity}`;
    toast.innerHTML = `
      <div class="ai-toast-icon">${icon}</div>
      <div class="ai-toast-body">
        <div class="ai-toast-title">${title}</div>
        <div class="ai-toast-text">${text}</div>
      </div>
      <button class="ai-toast-dismiss" onclick="this.parentElement.remove()">×</button>
    `;

    container.appendChild(toast);

    // Auto-dismiss after 12 seconds
    setTimeout(() => {
      if (toast.parentElement) {
        toast.style.animation = 'toast-slide-out 0.3s ease-in forwards';
        setTimeout(() => toast.remove(), 300);
      }
    }, 12000);

    // Max 3 toasts
    while (container.children.length > 3) {
      container.firstChild.remove();
    }
  }

  addInsightCard(icon, title, text) {
    const feed = document.getElementById('aiInsightsFeed');
    if (!feed) return;

    const item = document.createElement('div');
    item.className = 'ai-insight-item';
    item.innerHTML = `
      <div class="ai-insight-icon">${icon}</div>
      <div class="ai-insight-content">
        <div class="ai-insight-title">${title} <span style="font-size: 0.7rem; color: var(--text-muted);">${new Date().toLocaleTimeString()}</span></div>
        <div class="ai-insight-text">${text.substring(0, 200)}${text.length > 200 ? '...' : ''}</div>
      </div>
    `;

    feed.insertBefore(item, feed.firstChild);

    // Keep max 10 insights
    while (feed.children.length > 10) {
      feed.lastChild.remove();
    }
  }
}


// Instantiate and start on load
window.addEventListener('DOMContentLoaded', () => {
  const engine = new SimulationEngine();
  engine.init();

  const copilot = new GeminiCopilot(engine);
  copilot.init();
  
  // Expose for debugging
  window.ApexFlowEngine = engine;
  window.ApexFlowCopilot = copilot;
});

