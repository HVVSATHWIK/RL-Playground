/**
 * IndexedDB Persistent Model Storage
 * Preserves model weights, neural topologies, hyperparameters, and training histories
 * across browser refreshes for Robo-Dojo, Neural Network Playground, and RL Gridworld.
 */

const DB_NAME = 'RoboDojo_ML_Playground_DB';
const DB_VERSION = 1;

export interface StoredRobot {
  id: string;
  name: string;
  color: string;
  belt: number;
  /** The robot itself, in the same format as a saved file. */
  brain: string;
  tests: { round: number; wins: number }[];
  rewardWeights: Record<string, number>;
  savedAt: number;
}

export interface StoredNNData {
  datasetType: string;
  activationType: string;
  hiddenLayers: number[];
  learningRate: number;
  epoch: number;
  lossHistory: number[];
  weights: number[][][];
  biases: number[][];
  timestamp: number;
}

export interface StoredRLData {
  algorithmType: 'qlearning' | 'sarsa';
  epsilon: number;
  alpha: number;
  gamma: number;
  episode: number;
  episodeRewards: number[];
  episodeSteps: number[];
  gridCells?: string[][];
  qTable: number[][][];
  timestamp: number;
}

class PersistenceService {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        reject(new Error('IndexedDB not supported'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('dqn')) {
          db.createObjectStore('dqn');
        }
        if (!db.objectStoreNames.contains('logs')) {
          db.createObjectStore('logs', { keyPath: 'id', autoIncrement: true });
        }
        if (!db.objectStoreNames.contains('nn')) {
          db.createObjectStore('nn');
        }
        if (!db.objectStoreNames.contains('rl')) {
          db.createObjectStore('rl');
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error);
      };
    });

    return this.dbPromise;
  }

  // --- Robo-Dojo: every robot this person has trained ---
  async saveRobot(robot: StoredRobot): Promise<void> {
    try {
      const db = await this.getDB();
      const store = db.transaction('dqn', 'readwrite').objectStore('dqn');
      store.put(robot, `robot:${robot.id}`);
      store.put(robot.id, 'active');
    } catch (err) {
      console.warn('Could not save the robot in this browser:', err);
    }
  }

  async deleteRobot(id: string): Promise<void> {
    try {
      const db = await this.getDB();
      db.transaction('dqn', 'readwrite').objectStore('dqn').delete(`robot:${id}`);
    } catch {
      // Nothing was stored, so there is nothing to delete.
    }
  }

  async loadRobots(): Promise<{ robots: StoredRobot[]; active: string | null }> {
    const ask = <T,>(req: IDBRequest<T>) => new Promise<T>((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
    try {
      const db = await this.getDB();
      const store = db.transaction('dqn', 'readonly').objectStore('dqn');
      const [robots, active, old] = await Promise.all([
        ask(store.getAll(IDBKeyRange.bound('robot:', 'robot:\uffff'))) as Promise<StoredRobot[]>,
        ask(store.get('active')) as Promise<string | undefined>,
        // Before robots had names, there was only one.
        ask(store.get('dqn_checkpoint')) as Promise<{ serializedJson?: string; tests?: StoredRobot['tests']; rewardWeights?: Record<string, number> } | undefined>,
      ]);
      if (!robots.length && old?.serializedJson && old.tests) {
        robots.push({ id: 'first', name: 'My robot', color: '#ef4444', belt: 0, brain: old.serializedJson, tests: old.tests, rewardWeights: old.rewardWeights ?? {}, savedAt: 0 });
      }
      return { robots: robots.sort((a, b) => b.savedAt - a.savedAt), active: active ?? null };
    } catch {
      return { robots: [], active: null };
    }
  }

  // --- Neural Network Playground Methods ---
  async saveNN(data: StoredNNData): Promise<void> {
    try {
      const db = await this.getDB();
      const tx = db.transaction('nn', 'readwrite');
      tx.objectStore('nn').put(data, 'nn_checkpoint');
    } catch (err) {
      console.warn('Failed to persist NN weights to IndexedDB:', err);
    }
  }

  async loadNN(): Promise<StoredNNData | null> {
    try {
      const db = await this.getDB();
      return new Promise((resolve) => {
        const tx = db.transaction('nn', 'readonly');
        const req = tx.objectStore('nn').get('nn_checkpoint');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  // --- RL Gridworld Methods ---
  async saveRL(data: StoredRLData): Promise<void> {
    try {
      const db = await this.getDB();
      const tx = db.transaction('rl', 'readwrite');
      tx.objectStore('rl').put(data, 'rl_checkpoint');
    } catch (err) {
      console.warn('Failed to persist RL Q-table to IndexedDB:', err);
    }
  }

  async loadRL(): Promise<StoredRLData | null> {
    try {
      const db = await this.getDB();
      return new Promise((resolve) => {
        const tx = db.transaction('rl', 'readonly');
        const req = tx.objectStore('rl').get('rl_checkpoint');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }
}

export const persistenceService = new PersistenceService();
