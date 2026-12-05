import * as THREE from 'three';
import { SoundManager } from './SoundManager';
import { EARTH_FROM_MOON_SIZE } from './art/Stage4Art';
import { AssetManager } from './AssetManager';
import { Enemy } from './entities/Enemy';
import { Boss, BOSS_NAMES } from './entities/Boss';
import { AsteroidFortress } from './entities/AsteroidFortress';
import { SolarDock } from './entities/SolarDock';
import { VoidLeviathan } from './entities/VoidLeviathan';
import { MotherBrain } from './entities/MotherBrain';
import { MoonBody, MoonView } from './art/MoonShader';
import { ParticleManager } from './ParticleManager';
import { BlastDoor } from './entities/BlastDoor';
import { Launchpad } from './entities/Launchpad';
import { Difficulty } from './Difficulty';
import { ESCAPE_LENGTH, ESCAPE_SCROLL_SPEED } from './EscapeStage';
import {
  STAGE_WAVES, STAGE_SHIP_CAP, STAGE_HP_SCALE, BOSS_HP_SCALE, WAVE_GAP_SCALE, LOOP_GAP_FACTOR, LOOP_MIN_GAP_SCALE, LOOP_CAP_BONUS,
  SpawnSpec, expandFormation,
} from './Waves';

export class Level {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  bgMountains1!: THREE.Mesh;
  bgMountains2!: THREE.Mesh;
  bgCity1!: THREE.Mesh;
  bgCity2!: THREE.Mesh;
  bgMoon!: THREE.Mesh;
  /** The one Moon, seen from closer each stage (see MoonShader.ts). */
  moon = new MoonBody();
  // Stage 1 night-city extras (see art/Stage1Art.ts)
  bgSky!: THREE.Mesh;
  bgClouds1!: THREE.Mesh;
  bgClouds2!: THREE.Mesh;
  bgCityFar1!: THREE.Mesh;
  bgCityFar2!: THREE.Mesh;
  moonHalo!: THREE.Mesh;
  searchlights: THREE.Mesh[] = [];
  private cloudDrift = 0;
  private beamTime = 0;
  bgEarth!: THREE.Mesh;
  bgLunar1!: THREE.Mesh;
  bgLunar2!: THREE.Mesh;
  bgLunarFar1!: THREE.Mesh;
  // Stage 2 (asteroid belt): nebula sky, far dust band, mid rocks. Textures are assigned on first use.
  private beltLayers: { meshes: THREE.Mesh[]; tex: string; parallax: number }[] = [];
  // Stage 3 (lunar orbit): sun glare, receding Earth, distant wreckage. The Moon is `moon`.
  private orbitGlare!: THREE.Mesh;
  private orbitEarth!: THREE.Mesh;
  private orbitWreck: THREE.Mesh[] = [];
  private mineWarning = false;
  minefieldActive = false;
  private mineSpawnTimer = 0;
  bgLunarFar2!: THREE.Mesh;
  bgCavernFar1!: THREE.Mesh;
  bgCavernFar2!: THREE.Mesh;
  bgCavern1!: THREE.Mesh;
  bgCavern2!: THREE.Mesh;
  bgSolarDock1!: THREE.Mesh;
  bgSolarDock2!: THREE.Mesh;
  
  matMtn!: THREE.MeshBasicMaterial;
  matCity!: THREE.MeshBasicMaterial;
  matLunar!: THREE.MeshBasicMaterial;
  matSolarDock!: THREE.MeshBasicMaterial;
  matCavernFar1!: THREE.MeshBasicMaterial;
  matCavernFar2!: THREE.MeshBasicMaterial;
  matCavern1!: THREE.MeshBasicMaterial;
  matCavern2!: THREE.MeshBasicMaterial;

  starsPoints!: THREE.Points;
  starPositions!: Float32Array;

  enemies: Enemy[] = [];
  boss: Boss | null = null;
  scrollSpeed = 100;
  distance = 0;
  bossDistance = 4500;
  bossActive = false;
  /** Seconds left on the boss warning card; the boss spawns when it runs out. */
  bossIncomingTimer = 0;
  /** Matches the intro card's on-screen time (App hides it after 2.6 s). */
  static readonly BOSS_INTRO_TIME = 2.8;
  onBossIncoming: (name: string) => void = () => {};
  bossDefeated = false;
  currentStage = 1;
  hardcoreMode = false;

  asteroidWarning = false;
  asteroidFieldActive = false;
  asteroidSpawnTimer = 0;
  missileWarning = false;
  lunarTurretSectionActive = false;
  turretSpawnTimer = 0;
  enemySpawnDelay = 0;
  subbossSpawned = false;

  blastDoor: BlastDoor | null = null;
  blastDoorActive = false;
  blastDoorCleared = false;
  stage4SubbossSpawned = false;
  stage4Subboss: Enemy | null = null;

  launchpad: Launchpad | null = null;

  /** Stage 6: the camera stops at the exit shaft while the cutscene plays. */
  holdCamera = false;
  private vatBubbleTimer = 0;
  /** Stage 6 finale: out of the tunnel and over the lunar surface. */
  escapeSurface = false;

  // Wave director state (see Waves.ts)
  private waveIndex = 0;
  /** Wave ships spawned this stage (for the stage-clear kill %). */
  shipsSpawned = 0;
  private waveTimer = 0;
  private pendingSpawns: { delay: number; spec: SpawnSpec }[] = [];

  /** 'field' = asteroid field ahead; 'storm' = the stage 2 boss's meteor storm. */
  onAsteroidWarningUpdate: (active: boolean, kind?: 'field' | 'storm' | 'mines') => void = () => {};
  onMissileWarningUpdate: (active: boolean) => void = () => {};

  constructor(scene: THREE.Scene, camera: THREE.OrthographicCamera) {
    this.scene = scene;
    this.camera = camera;
    this.initBackgrounds();
    this.initStarfield();
  }

  initStarfield() {
    const starCount = 300;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);

    for (let i = 0; i < starCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 900;
      positions[i * 3 + 1] = 40 + Math.random() * 240;
      positions[i * 3 + 2] = -20;

      const isCyan = Math.random() > 0.4;
      colors[i * 3] = isCyan ? 0.3 : 1.0;
      colors[i * 3 + 1] = isCyan ? 0.9 : 0.5;
      colors[i * 3 + 2] = 1.0;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: 3,
      vertexColors: true,
      transparent: true,
      opacity: 0.9
    });

    this.starsPoints = new THREE.Points(geometry, material);
    this.starsPoints.frustumCulled = false; // Prevent frustum culling
    this.starsPoints.renderOrder = 0;
    this.starPositions = positions;
    this.scene.add(this.starsPoints);
  }

  /**
   * Stage 1 night-city layers, back to front: camera-anchored sky gradient,
   * moon halo, drifting clouds, far skyline, sweeping searchlights. (The
   * mountains and near skyline reuse the bgMountains/bgCity meshes.)
   */
  private initNightCity(tileGeo: THREE.PlaneGeometry) {
    const tex = (name: string) => AssetManager.getTexture(name);

    this.bgSky = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 600),
      new THREE.MeshBasicMaterial({ map: tex('night_sky'), depthWrite: false })
    );
    this.bgSky.position.set(0, 0, -30);
    this.bgSky.renderOrder = -2;
    this.scene.add(this.bgSky);

    this.moonHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshBasicMaterial({ map: tex('moon_halo'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    this.moonHalo.position.set(300, 200, -16);
    this.moonHalo.renderOrder = 1;
    this.scene.add(this.moonHalo);

    const cloudGeo = new THREE.PlaneGeometry(800, 200);
    const cloudMat = new THREE.MeshBasicMaterial({ map: tex('night_clouds'), transparent: true, depthWrite: false });
    this.bgClouds1 = new THREE.Mesh(cloudGeo, cloudMat);
    this.bgClouds2 = new THREE.Mesh(cloudGeo, cloudMat);
    for (const m of [this.bgClouds1, this.bgClouds2]) {
      m.position.set(0, 130, -13);
      m.renderOrder = 1;
      this.scene.add(m);
    }

    const farMat = new THREE.MeshBasicMaterial({ map: tex('bg_city_far'), transparent: true, depthWrite: false });
    this.bgCityFar1 = new THREE.Mesh(tileGeo, farMat);
    this.bgCityFar2 = new THREE.Mesh(tileGeo, farMat);
    for (const m of [this.bgCityFar1, this.bgCityFar2]) {
      m.position.set(0, -100, -8);
      m.renderOrder = 3;
      this.scene.add(m);
    }

    // Beam geometry pivots at its base so rotation sweeps it like a real searchlight.
    const beamGeo = new THREE.PlaneGeometry(110, 380);
    beamGeo.translate(0, 190, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      map: tex('searchlight_beam'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55,
    });
    for (let k = 0; k < 3; k++) {
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(0, -215, -6);
      beam.renderOrder = 3;
      this.scene.add(beam);
      this.searchlights.push(beam);
    }
  }

  /**
   * Stage 2 layers, back to front: nebula (0.02x, behind the stars), distant
   * dust band (0.12x), scattered mid-distance rocks (0.35x). Materials start
   * without a map so these textures aren't generated until Stage 2 needs them.
   */
  private initAsteroidBelt() {
    const make = (tex: string, w: number, h: number, y: number, z: number, order: number, parallax: number) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
      const meshes = [0, 1].map(() => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(0, y, z);
        m.renderOrder = order;
        m.visible = false;
        this.scene.add(m);
        return m;
      });
      this.beltLayers.push({ meshes, tex, parallax });
    };
    make('space_nebula', 800, 600, 0, -30, -2, 0.02);
    make('belt_far', 800, 260, -150, -12, 1, 0.12);
    make('belt_mid', 800, 600, 0, -7, 3, 0.35);
  }

  /** Stage 3 layers. Materials get their textures on first use, like the belt. */
  private initLunarOrbit() {
    const mk = (w: number, h: number, order: number, additive = false) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      }));
      m.renderOrder = order;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    this.orbitGlare = mk(320, 320, 1, true);
    this.orbitGlare.position.z = -16;
    this.orbitEarth = mk(EARTH_FROM_MOON_SIZE, EARTH_FROM_MOON_SIZE, 1);
    this.orbitEarth.position.z = -17;
    const wreckGeo = new THREE.PlaneGeometry(800, 300);
    const wreckMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.75 });
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(wreckGeo, wreckMat);
      m.renderOrder = 2; // in orbit between us and the Moon
      m.position.set(0, 120, -11);
      m.visible = false;
      this.scene.add(m);
      this.orbitWreck.push(m);
    }
  }

  private setLunarOrbitVisible(on: boolean) {
    const assign = (m: THREE.Mesh, tex: string) => {
      const mat = m.material as THREE.MeshBasicMaterial;
      if (on && !mat.map) { mat.map = AssetManager.getTexture(tex); mat.needsUpdate = true; }
      m.visible = on;
    };
    assign(this.orbitGlare, 'sun_glare');
    assign(this.orbitEarth, 'earth_far');
    for (const m of this.orbitWreck) assign(m, 'orbital_wreck');
  }

  private setAsteroidBeltVisible(on: boolean) {
    for (const layer of this.beltLayers) {
      const mat = layer.meshes[0].material as THREE.MeshBasicMaterial;
      if (on && !mat.map) {
        mat.map = AssetManager.getTexture(layer.tex);
        mat.needsUpdate = true;
      }
      for (const m of layer.meshes) m.visible = on;
    }
  }

  private setNightCityVisible(on: boolean) {
    for (const m of [this.bgSky, this.moonHalo, this.bgClouds1, this.bgClouds2, this.bgCityFar1, this.bgCityFar2, ...this.searchlights]) {
      m.visible = on;
    }
  }

  initBackgrounds() {
    const geo = new THREE.PlaneGeometry(800, 400);
    this.matMtn = new THREE.MeshBasicMaterial({ map: AssetManager.getTexture('bg_mountains'), transparent: true, depthWrite: false });
    this.bgMountains1 = new THREE.Mesh(geo, this.matMtn);
    this.bgMountains1.position.set(0, -100, -10);
    this.bgMountains1.renderOrder = 2;
    this.bgMountains2 = new THREE.Mesh(geo, this.matMtn);
    this.bgMountains2.position.set(800, -100, -10);
    this.bgMountains2.renderOrder = 2;
    
    this.scene.add(this.bgMountains1);
    this.scene.add(this.bgMountains2);

    this.matCity = new THREE.MeshBasicMaterial({ map: AssetManager.getTexture('bg_city'), transparent: true, depthWrite: false });
    this.bgCity1 = new THREE.Mesh(geo, this.matCity);
    this.bgCity1.position.set(0, -100, -5);
    this.bgCity1.renderOrder = 4;
    this.bgCity2 = new THREE.Mesh(geo, this.matCity);
    this.bgCity2.position.set(800, -100, -5);
    this.bgCity2.renderOrder = 4;

    this.scene.add(this.bgCity1);
    this.scene.add(this.bgCity2);

    this.initNightCity(geo);
    this.initAsteroidBelt();
    this.initLunarOrbit();

    this.bgMoon = this.moon.mesh;
    // In front of the star field; positioned per stage in update().
    this.bgMoon.position.set(300, 100, -15);
    this.bgMoon.renderOrder = 1;
    this.scene.add(this.bgMoon);

    const earthGeo = new THREE.PlaneGeometry(EARTH_FROM_MOON_SIZE, EARTH_FROM_MOON_SIZE); // 1 texel per world unit
    const earthMat = new THREE.MeshBasicMaterial({ map: AssetManager.getTexture('earth'), transparent: true, depthWrite: false });
    this.bgEarth = new THREE.Mesh(earthGeo, earthMat);
    this.bgEarth.position.set(300, 125, -14);
    this.bgEarth.renderOrder = 1;
    this.bgEarth.visible = false;
    this.scene.add(this.bgEarth);

    // Stage 4 lunar terrain: distant highlands (slow parallax) behind the
    // foothills + cratered plain (faster). Both have transparent skies so the
    // starfield and Earth show through.
    const matLunarFar = new THREE.MeshBasicMaterial({ map: AssetManager.getTexture('bg_lunar_far'), transparent: true, depthWrite: false });
    this.bgLunarFar1 = new THREE.Mesh(geo, matLunarFar);
    this.bgLunarFar1.position.set(0, -130, -7);
    this.bgLunarFar1.renderOrder = 2;
    this.bgLunarFar2 = new THREE.Mesh(geo, matLunarFar);
    this.bgLunarFar2.position.set(800, -130, -7);
    this.bgLunarFar2.renderOrder = 2;
    this.scene.add(this.bgLunarFar1);
    this.scene.add(this.bgLunarFar2);

    this.matLunar = new THREE.MeshBasicMaterial({ map: AssetManager.getTexture('bg_lunar'), transparent: true, depthWrite: false });
    this.bgLunar1 = new THREE.Mesh(geo, this.matLunar);
    this.bgLunar1.position.set(0, -130, -5);
    this.bgLunar1.renderOrder = 3;
    this.bgLunar2 = new THREE.Mesh(geo, this.matLunar);
    this.bgLunar2.position.set(800, -130, -5);
    this.bgLunar2.renderOrder = 3;
    
    this.scene.add(this.bgLunar1);
    this.scene.add(this.bgLunar2);

    this.matSolarDock = new THREE.MeshBasicMaterial({ map: AssetManager.getTexture('bg_solar_dock'), transparent: true, depthWrite: false });
    this.bgSolarDock1 = new THREE.Mesh(geo, this.matSolarDock);
    this.bgSolarDock1.position.set(0, 0, -10);
    this.bgSolarDock1.renderOrder = 2;
    this.bgSolarDock1.visible = false;
    this.bgSolarDock2 = new THREE.Mesh(geo, this.matSolarDock);
    this.bgSolarDock2.position.set(800, 0, -10);
    this.bgSolarDock2.renderOrder = 2;
    this.bgSolarDock2.visible = false;

    this.scene.add(this.bgSolarDock1);
    this.scene.add(this.bgSolarDock2);

    const geoCavern = new THREE.PlaneGeometry(800, 600);
    this.matCavernFar1 = new THREE.MeshBasicMaterial({ map: null, transparent: false, depthWrite: false, side: THREE.DoubleSide });
    this.matCavernFar2 = new THREE.MeshBasicMaterial({ map: null, transparent: false, depthWrite: false, side: THREE.DoubleSide });
    this.bgCavernFar1 = new THREE.Mesh(geoCavern, this.matCavernFar1);
    this.bgCavernFar1.position.set(0, 0, -8);
    this.bgCavernFar1.renderOrder = 2;
    this.bgCavernFar2 = new THREE.Mesh(geoCavern, this.matCavernFar2);
    this.bgCavernFar2.position.set(800, 0, -8);
    this.bgCavernFar2.renderOrder = 2;

    this.scene.add(this.bgCavernFar1);
    this.scene.add(this.bgCavernFar2);

    this.matCavern1 = new THREE.MeshBasicMaterial({ map: null, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.matCavern2 = new THREE.MeshBasicMaterial({ map: null, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.bgCavern1 = new THREE.Mesh(geoCavern, this.matCavern1);
    this.bgCavern1.position.set(0, 0, -4);
    this.bgCavern1.renderOrder = 4;
    this.bgCavern2 = new THREE.Mesh(geoCavern, this.matCavern2);
    this.bgCavern2.position.set(800, 0, -4);
    this.bgCavern2.renderOrder = 4;

    this.scene.add(this.bgCavern1);
    this.scene.add(this.bgCavern2);
  }

  setStage(stage: number) {
    this.currentStage = stage;
    this.distance = 0;
    this.bossActive = false;
    this.bossIncomingTimer = 0;
    this.bossDefeated = false;
    this.scrollSpeed = 100 + (stage - 1) * 20;

    this.asteroidWarning = false;
    this.asteroidFieldActive = false;
    this.asteroidSpawnTimer = 0;
    this.mineWarning = false;
    this.minefieldActive = false;
    this.mineSpawnTimer = 0;
    this.lunarTurretSectionActive = false;
    this.turretSpawnTimer = 0;
    this.enemySpawnDelay = 2.0;
    this.waveIndex = 0;
    this.waveTimer = 0;
    this.shipsSpawned = 0;
    this.pendingSpawns = [];
    this.subbossSpawned = false;
    this.blastDoorActive = false;
    this.blastDoorCleared = false;
    this.stage4SubbossSpawned = false;
    if (this.blastDoor) {
      this.blastDoor.destroy(this.scene);
      this.blastDoor = null;
    }
    this.stage4Subboss = null;
    this.asteroidWarning = false;
    this.missileWarning = false;
    this.onAsteroidWarningUpdate(false);
    this.onMissileWarningUpdate(false);

    // Stage lengths are sized so each wave script plays through once
    // (opening, set piece, crescendo) before the boss arrives.
    if (stage === 1) {
      this.bossDistance = 7500; // sub-boss at 3200
    } else if (stage === 2) {
      this.bossDistance = 9400; // asteroid field 3000-6000
    } else if (stage === 3) {
      this.bossDistance = 8400; // minefield 3800-6200
    } else if (stage === 4) {
      this.bossDistance = 8500;
    } else if (stage === 5) {
      this.bossDistance = 8000; // 60% cavern = 4800, 40% factory = 3200
    } else {
      // Stage 6 has no boss: the run ends at the exit shaft.
      this.bossDistance = ESCAPE_LENGTH;
      this.scrollSpeed = ESCAPE_SCROLL_SPEED;
    }
    this.holdCamera = false;
    this.escapeSurface = false;

    if (this.boss) {
      this.boss.destroy(this.scene);
      this.boss = null;
    }

    if (this.launchpad) {
      this.launchpad.destroy(this.scene);
      this.launchpad = null;
    }

    if (stage === 1) {
      this.matMtn.map = AssetManager.getTexture('bg_mountains');
      this.matCity.map = AssetManager.getTexture('bg_city');
      this.bgMountains1.visible = true;
      this.bgMountains2.visible = true;
      this.bgCity1.visible = true;
      this.bgCity2.visible = true;
      this.bgLunar1.visible = false;
      this.bgLunar2.visible = false;
      this.bgLunarFar1.visible = false;
      this.bgLunarFar2.visible = false;
      this.bgEarth.visible = false;
      this.bgSolarDock1.visible = false;
      this.bgSolarDock2.visible = false;
      this.bgCavernFar1.visible = false;
      this.bgCavernFar2.visible = false;
      this.bgCavern1.visible = false;
      this.bgCavern2.visible = false;
      this.bgMoon.visible = true;
      this.bgMoon.position.y = 200;
      this.moon.setView(Level.MOON_VIEWS[1]);
      this.moon.setRotation(0);
      this.setNightCityVisible(true);
      this.setAsteroidBeltVisible(false);
      this.setLunarOrbitVisible(false);

      // Create UK Military Base Launchpad at Stage 1 start
      this.launchpad = new Launchpad(this.scene, 0, 0);
    } else {
      // Level 2 and onwards: Remove city/mountain background and replace completely with deep space starfield!
      this.setNightCityVisible(false);
      if (stage === 2) AssetManager.ensure(AssetManager.STAGE2_TEXTURES);
      if (stage === 3) AssetManager.ensure(AssetManager.STAGE3_TEXTURES);
      if (stage === 4) AssetManager.ensure(AssetManager.STAGE4_TEXTURES);
      if (stage === 5 || stage === 6) AssetManager.ensure(AssetManager.STAGE5_TEXTURES);
      if (stage === 6) AssetManager.ensure(AssetManager.STAGE4_TEXTURES);
      this.setAsteroidBeltVisible(stage === 2);
      this.setLunarOrbitVisible(stage === 3);
      this.bgMountains1.visible = false;
      this.bgMountains2.visible = false;
      this.bgCity1.visible = false;
      this.bgCity2.visible = false;
      this.bgLunar1.visible = (stage === 4);
      this.bgLunar2.visible = (stage === 4);
      this.bgLunarFar1.visible = (stage === 4);
      this.bgLunarFar2.visible = (stage === 4);
      this.bgEarth.visible = (stage === 4);
      this.bgSolarDock1.visible = false;
      this.bgSolarDock2.visible = false;
      this.setCavernVisible(stage === 5 || stage === 6);
      this.bgMoon.visible = (stage === 1 || stage === 2 || stage === 3);
      
      if (stage === 2 || stage === 3) {
        this.moon.setView(Level.MOON_VIEWS[stage]);
        this.moon.setRotation(0);
      }

      // Stage 6 runs back out the way stage 5 came in, so its tiles are mirrored.
      for (const m of [this.bgCavernFar1, this.bgCavernFar2, this.bgCavern1, this.bgCavern2]) {
        m.scale.x = stage === 6 ? -1 : 1;
      }
      if (stage === 5) {
        for (const m of [this.matCavernFar1, this.matCavernFar2, this.matCavern1, this.matCavern2]) m.color.setRGB(1, 1, 1);
        this.matCavernFar1.map = AssetManager.getTexture('bg_cavern_far');
        this.matCavernFar1.needsUpdate = true;
        this.matCavernFar2.map = AssetManager.getTexture('bg_cavern_far');
        this.matCavernFar2.needsUpdate = true;
        this.matCavern1.map = AssetManager.getTexture('bg_cavern_entry');
        this.matCavern1.needsUpdate = true;
        this.matCavern2.map = AssetManager.getTexture('bg_cavern');
        this.matCavern2.needsUpdate = true;

        // Cavern Ceiling Blast Door Entrance at Stage 5 start (starts closed)
        this.blastDoor = new BlastDoor(this.scene, -180, 'horizontal', 210);
      }
    }
    this.matMtn.needsUpdate = true;
    this.matCity.needsUpdate = true;

    // Reposition stars relative to camera local bounds
    const starCount = 300;
    const posAttr = this.starsPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < starCount; i++) {
      this.starPositions[i * 3] = (Math.random() - 0.5) * 900;
      if (stage === 1) {
        this.starPositions[i * 3 + 1] = 40 + Math.random() * 240;
      } else if (stage === 4) {
        this.starPositions[i * 3 + 1] = -90 + Math.random() * 370;
      } else {
        this.starPositions[i * 3 + 1] = (Math.random() - 0.5) * 560;
      }
    }
    posAttr.needsUpdate = true;
    this.starsPoints.visible = !this.inTunnel;
  }

  /** Stages 5 and 6 (until the finale) are underground: no sky. */
  get inTunnel(): boolean {
    return this.currentStage === 5 || (this.currentStage === 6 && !this.escapeSurface);
  }

  private setCavernVisible(on: boolean) {
    this.bgCavernFar1.visible = on;
    this.bgCavernFar2.visible = on;
    this.bgCavern1.visible = on;
    this.bgCavern2.visible = on;
  }

  /**
   * Stage 6 tunnel: the near layer is locked to the play plane (so falling
   * girders and fire jets sit on the walls they come from), tile n centred at
   * n * 800. Factory first, then the throat, and the entry tile with the shaft
   * at the end. All tiles are mirrored (see setStage).
   */
  private updateEscapeTunnel(camX: number) {
    const W = 800;
    const base = Math.floor((camX + W / 2) / W) * W; // centre of the tile under the camera
    const near = (idx: number) => idx <= 5 ? 'bg_factory' : idx === 6 ? 'bg_cavern_to_factory'
      : idx < ESCAPE_LENGTH / W ? 'bg_cavern' : 'bg_cavern_entry';
    const left = camX >= base ? base : base - W;
    this.bgCavern1.position.x = left;
    this.bgCavern2.position.x = left + W;
    this.setTileMap(this.matCavern1, near(Math.round(left / W)));
    this.setTileMap(this.matCavern2, near(Math.round(left / W) + 1));

    // Far layer: slow parallax, swapping to the rock throat about when the near layer does.
    const farX = camX * 0.4;
    const far1 = camX - (farX % W);
    this.bgCavernFar1.position.x = far1;
    this.bgCavernFar2.position.x = far1 + W;
    const far = (tileX: number) => {
      const idx = Math.floor(tileX / W);
      return idx < 5 ? 'bg_factory_far' : idx === 5 ? 'bg_cavern_to_factory_far' : 'bg_cavern_far';
    };
    this.setTileMap(this.matCavernFar1, far(far1));
    this.setTileMap(this.matCavernFar2, far(far1 + W));
  }

  private setTileMap(mat: THREE.MeshBasicMaterial, name: string) {
    const tex = AssetManager.getTexture(name);
    if (mat.map !== tex) {
      mat.map = tex;
      mat.needsUpdate = true;
    }
  }

  /** Stage 6 finale: swap the tunnel for the lunar surface, Earth in the sky. */
  setEscapeSurface(on: boolean) {
    this.escapeSurface = on;
    this.setCavernVisible(!on);
    this.bgLunar1.visible = on;
    this.bgLunar2.visible = on;
    this.bgLunarFar1.visible = on;
    this.bgLunarFar2.visible = on;
    this.bgEarth.visible = on;
    this.starsPoints.visible = on;
    if (on) {
      const posAttr = this.starsPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 300; i++) this.starPositions[i * 3 + 1] = -90 + Math.random() * 370;
      posAttr.needsUpdate = true;
      // Drift slowly over the plain while the ship climbs away.
      this.holdCamera = false;
      this.scrollSpeed = 70;
    }
  }

  /**
   * The Moon at each stage of the approach. Same body, same face; only the
   * distance (radius) and the sun change. Stage 4 stands on it, stage 5 is inside.
   */
  static readonly MOON_VIEWS: Record<number, MoonView> = {
    1: { R: 44, planeW: 96, planeH: 96, cx: 0, cy: 0, sun: [0.3, 0.22, 0.93], tint: '#9fb4e8', tintAmt: 0.1, bump: 0.8 },
    2: { R: 78, planeW: 164, planeH: 164, cx: 0, cy: 0, sun: [0.72, 0.48, 0.42], bump: 0.9 },
    3: { R: 900, planeW: 820, planeH: 420, cx: 90, cy: -910, sun: [0.86, 0.32, 0.2], alien: 1, bump: 1.1 },
  };
  /** Stage 3 Moon plane centre (y); the sphere centre sits 910 lower, so the limb peaks near y = -100. */
  static readonly MOON3_Y = -90;
  private moonTime = 0;
  private heartT = 0;

  isCameraScrolling(player?: any): boolean {
    if (player && (player.isStage4Entry || player.isStage1Takeoff)) {
      return false;
    }
    if (this.holdCamera) return false;
    return !this.bossActive && this.bossIncomingTimer <= 0 && !(this.blastDoorActive && !this.blastDoorCleared);
  }

  /**
   * Scrolls the starfield's per-star offsets. Purely cosmetic, so it runs at
   * render rate (outside the fixed simulation step) to stay smooth on
   * high-refresh displays; vertex buffers can't be interpolated generically.
   */
  updateStarfield(dt: number) {
    if (!this.starsPoints.visible || dt <= 0) return;
    const posAttr = this.starsPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 300; i++) {
      this.starPositions[i * 3] -= (40 + (i % 5) * 25) * dt;
      if (this.starPositions[i * 3] < -450) {
        this.starPositions[i * 3] += 900;
        if (this.currentStage === 1) {
          this.starPositions[i * 3 + 1] = 40 + Math.random() * 240;
        } else if (this.currentStage === 4 || this.escapeSurface) {
          this.starPositions[i * 3 + 1] = -90 + Math.random() * 370;
        } else {
          this.starPositions[i * 3 + 1] = (Math.random() - 0.5) * 560;
        }
      }
    }
    posAttr.needsUpdate = true;
  }

  update(dt: number, particles?: ParticleManager, player?: any) {
    if (this.launchpad) {
      this.launchpad.update(dt);
      if (this.distance >= 1200) {
        this.launchpad.destroy(this.scene);
        this.launchpad = null;
      }
    }

    if (this.isCameraScrolling(player)) {
      this.distance += this.scrollSpeed * dt;
      // Stage 6 ends at the exit shaft; the finale takes it from there.
      if (this.currentStage === 6 && !this.escapeSurface) this.distance = Math.min(this.distance, ESCAPE_LENGTH);
      this.camera.position.x = this.distance;
    }

    // Parallax scrolling
    const camX = this.camera.position.x;
    
    // Starfield anchored to camera (per-star scrolling happens in updateStarfield)
    this.starsPoints.visible = !this.inTunnel;
    this.starsPoints.position.x = camX;

    // Stage 1 night-city layers
    if (this.currentStage === 1) {
      this.bgSky.position.x = camX;

      this.cloudDrift += dt * 6; // clouds drift on their own as well as parallaxing
      const cloudX = camX * 0.06 + this.cloudDrift;
      this.bgClouds1.position.x = camX - (cloudX % 800);
      this.bgClouds2.position.x = this.bgClouds1.position.x + 800;

      const farX = camX * 0.25;
      this.bgCityFar1.position.x = camX - (farX % 800);
      this.bgCityFar2.position.x = this.bgCityFar1.position.x + 800;

      // Searchlights are planted in the far skyline and sweep slowly.
      this.beamTime += dt;
      const tileLeft = this.bgCityFar1.position.x - 400;
      const anchors = [150, 430, 690];
      for (let k = 0; k < this.searchlights.length; k++) {
        let bx = tileLeft + anchors[k];
        if (bx < camX - 460) bx += 800;
        const beam = this.searchlights[k];
        beam.position.x = bx;
        beam.rotation.z = Math.sin(this.beamTime * (0.35 + k * 0.08) + k * 2.1) * 0.55;
      }
    }

    // Background layer 1 (mountains)
    const mtnX = camX * 0.1;
    this.bgMountains1.position.x = camX - (mtnX % 800);
    this.bgMountains2.position.x = this.bgMountains1.position.x + 800;

    // Background layer 2 (City skyline) - Starts offscreen to the right of launchpad, scrolling into view as player flies forward
    if (this.currentStage === 1) {
      const cityStartWorld = 450 + camX * 0.5;
      const tileIndex = Math.max(0, Math.floor((camX - 400 - cityStartWorld) / 800));
      const tile0Left = cityStartWorld + tileIndex * 800;
      this.bgCity1.position.x = tile0Left + 400;
      this.bgCity2.position.x = tile0Left + 800 + 400;
    } else {
      const cityX = camX * 0.5;
      this.bgCity1.position.x = camX - (cityX % 800);
      this.bgCity2.position.x = this.bgCity1.position.x + 800;
    }

    // Lunar layer
    const lunarX = camX * 0.6;
    this.bgLunar1.position.x = camX - (lunarX % 800);
    this.bgLunar2.position.x = this.bgLunar1.position.x + 800;
    const lunarFarX = camX * 0.3;
    this.bgLunarFar1.position.x = camX - (lunarFarX % 800);
    this.bgLunarFar2.position.x = this.bgLunarFar1.position.x + 800;

    // Solar Dock layer
    if (this.bgSolarDock1.visible) {
      const dockX = camX * 0.35;
      this.bgSolarDock1.position.x = camX - (dockX % 800);
      this.bgSolarDock2.position.x = this.bgSolarDock1.position.x + 800;
    }

    // Stage 5: steady light in the tunnel. Once the Mother Brain wakes, a
    // lub-dub heartbeat darkens and brightens the walls, racing as it nears death.
    if (this.currentStage === 5 && this.bossDefeated) {
      // Self-destruct: red alarm light, pulsing.
      this.heartT += dt;
      const a = 0.5 + 0.5 * Math.sin(this.heartT * Math.PI * 2 * 1.1);
      this.matCavern1.color.setRGB(1, 0.6 - 0.2 * a, 0.5 - 0.22 * a);
      this.matCavern2.color.copy(this.matCavern1.color);
      this.matCavernFar1.color.setRGB(0.85, 0.45, 0.4);
      this.matCavernFar2.color.setRGB(0.85, 0.45, 0.4);
    } else if (this.currentStage === 5) {
      const dread = this.boss && (this.boss as any).dread !== undefined ? (this.boss as any).dread : 0;
      this.heartT += dt * (1 / (1.15 - 0.55 * dread));
      const ph = this.heartT % 1;
      const beat = this.bossActive
        ? Math.exp(-(((ph - 0.04) / 0.05) ** 2)) + 0.65 * Math.exp(-(((ph - 0.26) / 0.05) ** 2))
        : 0.75;
      const near = 0.8 + 0.2 * beat, far = 0.86 + 0.14 * beat;
      this.matCavern1.color.setRGB(near, near * (0.97 - dread * 0.08), near * (0.97 - dread * 0.08));
      this.matCavern2.color.copy(this.matCavern1.color);
      this.matCavernFar1.color.setRGB(far, far, far);
      this.matCavernFar2.color.setRGB(far, far, far);
    }

    // Stage 5 Cavern / Factory Layer (Multi-Layer Parallax)
    if (this.currentStage === 5) {
      const tileWidth = 800;

      // 1. Far Background Layer (Scrolling at 0.4 speed relative to camera)
      const farX = camX * 0.4;
      const farTile1X = camX - (farX % tileWidth);
      const farTile2X = farTile1X + tileWidth;

      this.bgCavernFar1.position.x = farTile1X;
      this.bgCavernFar2.position.x = farTile2X;

      const getFarTexForTile = (tileX: number) => {
        const tileIdx = Math.floor(tileX / tileWidth);
        if (tileIdx < 6) {
          return AssetManager.getTexture('bg_cavern_far');
        } else if (tileIdx === 6) {
          return AssetManager.getTexture('bg_cavern_to_factory_far');
        } else {
          return AssetManager.getTexture('bg_factory_far');
        }
      };

      const farTex1 = getFarTexForTile(farTile1X);
      if (this.matCavernFar1.map !== farTex1) {
        this.matCavernFar1.map = farTex1;
        this.matCavernFar1.needsUpdate = true;
      }
      const farTex2 = getFarTexForTile(farTile2X);
      if (this.matCavernFar2.map !== farTex2) {
        this.matCavernFar2.map = farTex2;
        this.matCavernFar2.needsUpdate = true;
      }

      // 2. Near Foreground Layer (Scrolling at 0.8 speed relative to camera)
      const nearX = camX * 0.8;
      const nearTile1X = camX - (nearX % tileWidth);
      const nearTile2X = nearTile1X + tileWidth;

      this.bgCavern1.position.x = nearTile1X;
      this.bgCavern2.position.x = nearTile2X;

      const getNearTexForTile = (tileX: number) => {
        const tileIdx = Math.floor(tileX / tileWidth);
        if (tileIdx <= 0) {
          return AssetManager.getTexture('bg_cavern_entry');
        } else if (tileIdx < 6) {
          return AssetManager.getTexture('bg_cavern');
        } else if (tileIdx === 6) {
          return AssetManager.getTexture('bg_cavern_to_factory');
        } else {
          return AssetManager.getTexture('bg_factory');
        }
      };

      const nearTex1 = getNearTexForTile(nearTile1X);
      if (this.matCavern1.map !== nearTex1) {
        this.matCavern1.map = nearTex1;
        this.matCavern1.needsUpdate = true;
      }

      const nearTex2 = getNearTexForTile(nearTile2X);
      if (this.matCavern2.map !== nearTex2) {
        this.matCavern2.map = nearTex2;
        this.matCavern2.needsUpdate = true;
      }
    }

    if (this.currentStage === 6 && !this.escapeSurface) this.updateEscapeTunnel(camX);

    // Moon & Earth Parallax
    if (this.currentStage === 4 || this.escapeSurface) {
      // Earth is effectively at infinity and hangs fixed in the lunar sky, so it
      // stays put on screen: right of the HUD's hi-score and clear of the boss
      // bar, with the far hills cutting off the bottom of the disc.
      this.bgEarth.position.x = camX + 300;
      this.bgEarth.position.y = 55;
    } else if (this.currentStage === 3) {
      // In orbit: the Moon's limb fills the bottom of the screen and its
      // surface rolls past (rotation about the view axis) as we fly.
      this.bgMoon.position.x = camX;
      this.bgMoon.position.y = Level.MOON3_Y;
      this.moon.setRotation((camX * 0.22) / Level.MOON_VIEWS[3].R);
      this.moonTime += dt;
      this.moon.setTime(this.moonTime);
      // The sun's glare hangs in the top-right corner; Earth recedes behind us at top-left.
      this.orbitGlare.position.set(camX + 400, 300, -16);
      // Left half off screen and low enough to stay clear of the score readout.
      this.orbitEarth.position.set(camX - 400 - camX * 0.004, 100, -17);
      const off = (camX * 0.15) % 800;
      this.orbitWreck[0].position.x = camX - off;
      this.orbitWreck[1].position.x = camX - off + 800;
    } else if (this.currentStage === 2) {
      this.bgMoon.position.x = camX + 250 - (camX * 0.03); // Closer now: twice the size it was over the city
      // Low enough that its drift (left, over the stage) ends below the boss bar.
      this.bgMoon.position.y = 125;
      for (const layer of this.beltLayers) {
        const off = (camX * layer.parallax) % 800;
        layer.meshes[0].position.x = camX - off;
        layer.meshes[1].position.x = camX - off + 800;
      }
    } else if (this.currentStage === 1) {
      this.bgMoon.position.x = camX + 290 - (camX * 0.01);
      this.bgMoon.position.y = 200;
      this.moonHalo.position.x = this.bgMoon.position.x;
      this.moonHalo.position.y = this.bgMoon.position.y;
    }

    // Level 2 Asteroid Field State Management
    if (this.currentStage === 2 && !this.bossActive && !this.bossDefeated) {
      if (this.distance >= 2500 && this.distance < 3000) {
        if (!this.asteroidWarning) {
          this.asteroidWarning = true;
          this.onAsteroidWarningUpdate(true);
        }
      } else if (this.distance >= 3000 && this.distance < 6000) {
        if (this.asteroidWarning) {
          this.asteroidWarning = false;
          this.onAsteroidWarningUpdate(false);
        }
        this.asteroidFieldActive = true;
      } else if (this.distance >= 6000) {
        if (this.asteroidFieldActive) {
          this.asteroidFieldActive = false;
        }
      }
    }

    // Level 3 minefield: warning, then proximity mines drift in among the waves.
    if (this.currentStage === 3 && !this.bossActive && !this.bossDefeated) {
      const d = this.distance;
      const warn = d >= 3300 && d < 3800;
      if (warn !== this.mineWarning) {
        this.mineWarning = warn;
        this.onAsteroidWarningUpdate(warn, 'mines');
      }
      this.minefieldActive = d >= 3800 && d < 6200;
    }

    // Level 4 Lunar Surface Turret State Management & Missile Defence Warning
    if (this.currentStage === 4 && !this.bossActive && !this.bossDefeated) {
      if (this.distance >= 3700 && this.distance < 4500) {
        if (!this.missileWarning) {
          this.missileWarning = true;
          this.onMissileWarningUpdate(true);
        }
      } else if (this.distance >= 4500 && this.distance < 6800) {
        if (this.missileWarning) {
          this.missileWarning = false;
          this.onMissileWarningUpdate(false);
        }
        this.lunarTurretSectionActive = true;
      } else {
        if (this.missileWarning) {
          this.missileWarning = false;
          this.onMissileWarningUpdate(false);
        }
        this.lunarTurretSectionActive = false;
      }
    }

    // Stage 4 Lunar Surface Floor Blast Door
    if (this.currentStage === 4 && !this.bossDefeated) {
      if (!this.blastDoor && this.distance >= 6800) {
        this.blastDoor = new BlastDoor(this.scene, 8600, 'horizontal');
      }
    }

    // Stage 5 factory: the specimen vats bubble away in the background.
    if (this.currentStage === 5 && this.distance > 5000 && !this.bossDefeated) {
      this.vatBubbleTimer -= dt;
      if (this.vatBubbleTimer <= 0) {
        this.vatBubbleTimer = 0.35 + Math.random() * 1.1;
        SoundManager.playVatBubble(0.03 + Math.random() * 0.04);
      }
    }

    // Stage 5 Blast Door & Gatekeeper Sub-boss Trigger
    if (this.currentStage === 5 && !this.bossActive && !this.bossDefeated) {
      // Clean up ceiling entrance blast door once camera has scrolled past
      if (this.blastDoor && this.distance >= 1000 && this.blastDoor.x < 0) {
        this.blastDoor.destroy(this.scene);
        this.blastDoor = null;
      }

      // Pre-instantiate BlastDoor in world space at X = 5080 so it scrolls smoothly into view
      if (!this.blastDoor && this.distance >= 3000) {
        this.blastDoor = new BlastDoor(this.scene, 5080);
      }

      // Trigger subboss fight when camera reaches distance 4800
      if (this.distance >= 4800 && !this.stage4SubbossSpawned) {
        this.stage4SubbossSpawned = true;
        this.blastDoorActive = true;
        this.blastDoorCleared = false;

        // Spawn subboss off-screen right (camX + 550) so it flies into the arena smoothly
        this.stage4Subboss = new Enemy(this.scene, 'subboss_gatekeeper', camX + 550, 0, 'subboss_gatekeeper');
        this.enemies.push(this.stage4Subboss);
      }
    }

    if (this.blastDoor) {
      this.blastDoor.update(dt);

      if (this.blastDoorActive) {
        // Check if subboss defeated
        if (this.stage4Subboss && !this.stage4Subboss.active && !this.blastDoor.isOpening && !this.blastDoor.isOpen) {
          this.blastDoor.open();
        }

        if (this.blastDoor.isOpen && !this.blastDoorCleared) {
          this.blastDoorCleared = true;
        }
      }
    }

    if (this.bossIncomingTimer > 0) {
      this.bossIncomingTimer -= dt;
      if (this.bossIncomingTimer <= 0) {
        this.bossIncomingTimer = 0;
        this.spawnBoss(camX);
        this.bossActive = true;
      }
    }

    // Ships from already-launched formations keep arriving on their own timers.
    this.updatePendingSpawns(dt, camX);

    // Spawning logic
    if (!this.isCameraScrolling(player)) {
      // Pause enemy spawn delay countdown and spawning during takeoff/cutscenes
    } else if (this.enemySpawnDelay > 0) {
      this.enemySpawnDelay -= dt;
    } else {
      if (!this.bossActive && !this.bossDefeated && !(this.blastDoorActive && !this.blastDoorCleared) && this.distance < this.bossDistance) {
        if (this.currentStage === 1 && this.distance >= 3200 && !this.subbossSpawned) {
          this.subbossSpawned = true;
          const subboss = new Enemy(this.scene, 'subboss1', camX + 500, 0, 'subboss');
          this.enemies.push(subboss);
        }

        if (this.asteroidFieldActive) {
          // Asteroid field active: NO regular enemies spawn, only asteroids!
          // Irregular cadence; large rocks split into fragments when destroyed (Game.onEnemyKilled).
          this.asteroidSpawnTimer -= dt;
          if (this.asteroidSpawnTimer <= 0) {
            this.asteroidSpawnTimer = 0.2 + Math.random() * 0.14;

            const hasGoldenAsteroid = this.enemies.some(e => e.active && e.type === 'asteroid_gold');
            let type: string;
            if (!hasGoldenAsteroid && Math.random() < 0.12) {
              type = 'asteroid_gold';
            } else {
              type = Math.random() < 0.38 ? 'asteroid_large' : 'asteroid_small';
            }

            const y = (Math.random() - 0.5) * 520;
            const asteroid = new Enemy(this.scene, type, camX + 500, y, 'straight');
            this.enemies.push(asteroid);
          }
        } else if (this.minefieldActive) {
          this.mineSpawnTimer -= dt;
          if (this.mineSpawnTimer <= 0) {
            this.mineSpawnTimer = 0.55 + Math.random() * 0.35;
            const y = (Math.random() - 0.5) * 480;
            this.enemies.push(new Enemy(this.scene, 'solar_mine', camX + 480, y, 'straight'));
          }
          // Ships keep coming at half strength: mines shape where you can fly.
          this.runWaveDirector(dt, 0.5, 1.7);
        } else if (this.lunarTurretSectionActive) {
          // Lunar Turret Section
          this.turretSpawnTimer += dt;
          if (this.turretSpawnTimer > 1.2) {
            this.turretSpawnTimer = 0;
            // Spawn turret at bottom of screen on the lunar surface
            // The lunar surface is visually around y=-240
            const y = -230 + (Math.random() * 10 - 5);
            const turret = new Enemy(this.scene, 'turret', camX + 500, y, 'turret');
            this.enemies.push(turret);
          }
          
          // Air waves continue at half density while the turrets carry the section.
          this.runWaveDirector(dt, 0.5, 1.6);
        } else {
          // Formations hold off while a sub-boss has the stage.
          const subbossActive = this.enemies.some(e => e.active && e.type === 'subboss1');
          if (!subbossActive) {
            this.runWaveDirector(dt, 1, 1);
          }
        }
      } else if (!this.bossActive && !this.bossDefeated && this.distance >= this.bossDistance && this.currentStage !== 6) {
        if (this.asteroidWarning) {
          this.asteroidWarning = false;
          this.onAsteroidWarningUpdate(false);
        }
        if (this.missileWarning) {
          this.missileWarning = false;
          this.onMissileWarningUpdate(false);
        }
        this.asteroidFieldActive = false;
        this.minefieldActive = false;
        if (this.mineWarning) { this.mineWarning = false; this.onAsteroidWarningUpdate(false, 'mines'); }
        this.lunarTurretSectionActive = false;
        // Hold the boss back until its warning card has cleared.
        this.bossIncomingTimer = Level.BOSS_INTRO_TIME;
        this.onBossIncoming(BOSS_NAMES[this.currentStage] ?? BOSS_NAMES[5]);
      }
    }
  }

  /**
   * Mid-stage checkpoint: CONTINUE after a game over resumes here once it has
   * been passed. Each sits just before the stage's set piece, so the restart
   * replays the warning and lands you at the interesting part.
   */
  static readonly CHECKPOINTS: Record<number, number> = {
    1: 3000, // before the sub-boss
    2: 2800, // asteroid-field warning
    3: 3400, // minefield warning
    4: 3800, // missile-defence warning
    5: 4200, // before the gatekeeper door
    6: 5600, // into the rock throat
  };

  /** Formations launched so far this stage (for the debug overlay). */
  get wavesLaunched(): number {
    return this.waveIndex;
  }

  checkpointDistance(): number {
    return Level.CHECKPOINTS[this.currentStage] ?? Infinity;
  }

  /** After setStage(): skip ahead to the checkpoint, with the wave script caught up to match. */
  jumpToCheckpoint() {
    const d = this.checkpointDistance();
    if (!isFinite(d)) return;
    this.distance = d;
    this.camera.position.x = d;
    const script = STAGE_WAVES[this.currentStage];
    if (script && script.length) {
      this.waveIndex = Math.floor(script.length * Math.min(1, d / this.bossDistance));
    }
    this.enemySpawnDelay = 2.5;
    // The stage 1 launchpad and stage 5 entrance door are behind us now.
    if (this.launchpad) {
      this.launchpad.destroy(this.scene);
      this.launchpad = null;
    }
    if (this.blastDoor && this.currentStage === 5) {
      this.blastDoor.destroy(this.scene);
      this.blastDoor = null;
    }
  }

  /**
   * Launch the next scripted formation when its gap has elapsed and there's
   * room under the ship cap. `capScale`/`gapScale` thin the waves out during
   * sections where something else (e.g. ground turrets) provides the threat.
   */
  private runWaveDirector(dt: number, capScale: number, gapScale: number) {
    this.waveTimer -= dt;
    if (this.waveTimer > 0) return;

    const script = STAGE_WAVES[this.currentStage];
    if (!script || script.length === 0) return;

    // Each time the script loops (the stage is running long), tighten it.
    const loop = Math.floor(this.waveIndex / script.length);
    const loopGapScale = Math.max(LOOP_MIN_GAP_SCALE, Math.pow(LOOP_GAP_FACTOR, loop));
    const cap = Math.max(3, Math.round((STAGE_SHIP_CAP[this.currentStage] ?? 8) * capScale)
      + Difficulty.current.capBonus + (this.hardcoreMode ? 4 : 0) + loop * LOOP_CAP_BONUS);
    let alive = this.pendingSpawns.length;
    for (const e of this.enemies) {
      if (e.active && !e.type.startsWith('asteroid') && e.type !== 'turret' && e.type !== 'solar_mine' && !e.type.startsWith('subboss')) alive++;
    }
    if (alive >= cap) return; // wait for the player to thin the field

    const entry = script[this.waveIndex % script.length];
    this.waveIndex++;
    for (const spec of expandFormation(entry)) {
      this.pendingSpawns.push({ delay: spec.delay, spec });
    }
    this.waveTimer = entry.gap * (this.hardcoreMode ? 0.65 : 1) * Difficulty.current.waveGap
      * gapScale * loopGapScale * WAVE_GAP_SCALE;
  }

  private updatePendingSpawns(dt: number, camX: number) {
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const p = this.pendingSpawns[i];
      p.delay -= dt;
      if (p.delay <= 0) {
        this.spawnFromSpec(p.spec, camX);
        this.pendingSpawns.splice(i, 1);
      }
    }
  }

  private spawnFromSpec(spec: SpawnSpec, camX: number) {
    // Spawn just past the right edge (screen x = +400), or at an explicit
    // screen x for edge-entry formations like the pincer.
    const x = spec.screenX !== undefined ? camX + spec.screenX : camX + 450 + spec.dx;
    const e = new Enemy(this.scene, spec.type, x, spec.y, spec.pattern);
    if (spec.targetY !== undefined) e.targetY = spec.targetY;
    if (spec.dir !== undefined) e.peelDir = spec.dir;
    this.toughen(e);
    e.fromWave = true;
    this.shipsSpawned++;
    // A short grace before the first shot, so ships don't fire the instant they appear.
    e.fireCooldown = 0.5 + Math.random() * 0.8;
    this.enemies.push(e);
  }

  /** Scale a regular ship's hit points to the current stage (and hardcore mode). */
  private toughen(e: Enemy) {
    const scale = (STAGE_HP_SCALE[this.currentStage] ?? 1) * Difficulty.current.enemyHp * (this.hardcoreMode ? 1.25 : 1);
    if (scale === 1) return;
    e.maxHp = e.hp = Math.max(1, Math.round(e.maxHp * scale));
  }

  spawnBoss(camX: number) {
    const boss = this.currentStage === 2 ? new AsteroidFortress(this.scene, camX + 520, 0)
      : this.currentStage === 3 ? new SolarDock(this.scene, camX + 520, 0)
      : this.currentStage === 4 ? new VoidLeviathan(this.scene, camX + 300, 0)
      : this.currentStage === 5 ? new MotherBrain(this.scene, camX + 520, 0)
      : new Boss(this.scene, camX + 500, 0, this.currentStage);
    // Difficulty (and hardcore) scale the core and every turret alike.
    const k = (BOSS_HP_SCALE[this.currentStage] ?? 1) * Difficulty.current.bossHp * (this.hardcoreMode ? 1.15 : 1);
    if (k !== 1) {
      boss.maxHp = boss.hp = Math.round(boss.maxHp * k);
      for (const t of boss.turrets) t.maxHp = t.hp = Math.max(1, Math.round(t.maxHp * k));
    }
    this.boss = boss;
  }
}

