const DB_NAME = 'ImageGalleryDB';
const STORE_NAME = 'images';
const DB_VERSION = 1;

let db: IDBDatabase | null = null;

const initDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    if (db) {
      return resolve(db);
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      console.error('IndexedDB error:', request.error);
      reject('Error opening IndexedDB.');
    };

    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const database = (event.target as IDBOpenDBRequest).result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { autoIncrement: true });
      }
    };
  });
};

export const addImage = async (blob: Blob): Promise<void> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.add(blob);

    request.onsuccess = () => resolve();
    request.onerror = () => {
      console.error('Error adding image to IndexedDB:', request.error);
      reject('Could not save image.');
    };
  });
};

export const addImages = async (blobs: Blob[]): Promise<void> => {
    const db = await initDB();
    return new Promise((resolve, reject) => {
      if (blobs.length === 0) {
        return resolve();
      }
  
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
  
      let completedCount = 0;
  
      blobs.forEach(blob => {
        const request = store.add(blob);
        request.onerror = () => {
          console.error('Error adding an image to IndexedDB store:', request.error);
          transaction.abort();
          reject(`Could not save image: ${request.error?.message}`);
        };
        request.onsuccess = () => {
            completedCount++;
        };
      });
  
      transaction.oncomplete = () => {
        resolve();
      };
  
      transaction.onerror = () => {
        console.error('Transaction error while adding images:', transaction.error);
        reject('Transaction failed while saving images.');
      };
    });
  };

export const getAllImages = async (): Promise<Blob[]> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => {
      // Return in reverse chronological order to show newest first
      resolve(request.result.reverse());
    };
    request.onerror = () => {
      console.error('Error getting images from IndexedDB:', request.error);
      reject('Could not load images.');
    };
  });
};

export const clearImages = async (): Promise<void> => {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.clear();

    request.onsuccess = () => resolve();
    request.onerror = () => {
      console.error('Error clearing images from IndexedDB:', request.error);
      reject('Could not clear gallery.');
    };
  });
};
