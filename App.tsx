import React, { useState, useCallback, useRef, useEffect } from 'react';
import { editImageWithPrompt } from './services/geminiService';
import { Spinner } from './components/Spinner';
import { addImages, getAllImages, clearImages } from './services/dbService';

const INITIAL_PROMPT = "Transform this into a professional, happy family portrait. Improve the lighting, composition, and overall quality to make it look like a studio photograph.";

const promptTemplates = [
  { name: 'Vintage', prompt: 'Transform this into a professional, happy family portrait with a vintage, sepia-toned look and slight film grain.' },
  { name: 'Modern', prompt: 'Transform this into a professional, happy family portrait with modern, clean, bright, and airy lighting.' },
  { name: 'Fantasy', prompt: 'Reimagine this as a professional, happy family portrait in a fantasy style, with magical elements and an ethereal atmosphere.' },
  { name: 'Oil Painting', prompt: 'Transform this into a classical oil painting with rich textures and dramatic, chiaroscuro lighting.' },
  { name: 'Cinematic', prompt: 'Give this a cinematic feel, with dramatic lighting, a wide aspect ratio, and a moody color grade, like a movie still.' },
];


interface HeaderProps {
  onToggleGallery: () => void;
  galleryImageCount: number;
}

const Header: React.FC<HeaderProps> = ({ onToggleGallery, galleryImageCount }) => (
  <header className="py-6 px-4 sm:px-6 lg:px-8 bg-gray-900/50 backdrop-blur-sm border-b border-gray-700 sticky top-0 z-10">
    <div className="max-w-7xl mx-auto flex items-center justify-between">
      <div className="flex items-center space-x-3">
        <svg className="w-8 h-8 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
        <h1 className="text-2xl font-bold text-white">AI Portrait Enhancer</h1>
      </div>
      <button 
        onClick={onToggleGallery} 
        className="relative bg-indigo-600 text-white font-semibold py-2 px-4 rounded-lg hover:bg-indigo-500 transition-all duration-300 flex items-center space-x-2"
        aria-label={`View gallery with ${galleryImageCount} images`}
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
        <span>Gallery</span>
        {galleryImageCount > 0 && (
          <span className="absolute -top-2 -right-2 bg-green-500 text-white text-xs font-bold rounded-full h-5 w-5 flex items-center justify-center">
            {galleryImageCount}
          </span>
        )}
      </button>
    </div>
  </header>
);

const dataURLtoBlob = (dataurl: string): Blob => {
  const arr = dataurl.split(',');
  const mimeMatch = arr[0].match(/:(.*?);/);
  if (!mimeMatch) {
    throw new Error('Invalid data URL');
  }
  const mime = mimeMatch[1];
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new Blob([u8arr], { type: mime });
};

// Helper function to add a watermark to an image
const addWatermark = (imageUrl: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return reject(new Error('Could not get canvas context'));
      }

      ctx.drawImage(img, 0, 0);

      const fontSize = Math.max(16, Math.round(img.width / 40));
      ctx.font = `bold ${fontSize}px "Helvetica Neue", sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      const padding = fontSize;

      ctx.fillText('AI Portrait', canvas.width - padding, canvas.height - padding);
      
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = (err) => {
      console.error("Failed to load image for watermarking", err);
      reject(new Error('Image could not be loaded for watermarking.'));
    };
    img.src = imageUrl;
  });
};


type CapturedImage = {
  id: string;
  url: string;
};

const App: React.FC = () => {
  const [prompt, setPrompt] = useState<string>(INITIAL_PROMPT);
  const [generatedImageUrls, setGeneratedImageUrls] = useState<string[]>([]);
  const [capturedImages, setCapturedImages] = useState<CapturedImage[]>([]);
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [isGalleryOpen, setIsGalleryOpen] = useState<boolean>(false);
  const [selectedGalleryImage, setSelectedGalleryImage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let isMounted = true;
    getAllImages()
      .then(imageBlobs => {
        if (isMounted) {
          const imageUrls = imageBlobs.map(blob => URL.createObjectURL(blob));
          setGalleryImages(imageUrls);
        }
      })
      .catch(err => {
        console.error("Failed to load images from IndexedDB", err);
        setError("Could not load saved images from the database.");
      });
  
    return () => {
      isMounted = false;
      galleryImages.forEach(url => URL.revokeObjectURL(url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleOpenCamera = useCallback(async () => {
    stopCamera();
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setIsCameraOpen(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotFoundError") {
        setError("No camera found. Please connect a camera or upload a file from your computer.");
      } else {
        setError("Could not access the camera. Please grant permission in your browser settings.");
      }
      console.error("Camera access error:", err);
    }
  }, [stopCamera]);

  const handleTakePicture = useCallback(() => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        const newImage: CapturedImage = { id: `cam-${Date.now()}`, url: dataUrl };
        setCapturedImages(prev => [...prev, newImage]);
      }
      stopCamera();
    }
  }, [stopCamera]);
  
  const handleBrowseClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setError(null);

    const fileToDataURL = (file: File): Promise<string> =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = (error) => reject(error);
        reader.readAsDataURL(file);
      });

    try {
      const dataUrls = await Promise.all(Array.from(files).map(fileToDataURL));
      const newImages: CapturedImage[] = dataUrls.map((url, index) => ({
        id: `${files[index].name}-${Date.now()}-${index}`,
        url: url,
      }));
      setCapturedImages(prev => [...prev, ...newImages]);
    } catch (err) {
      setError("Failed to read one or more files.");
      console.error(err);
    }

    if (event.target) {
      event.target.value = ''; // Allow re-selecting the same files
    }
  };

  const handleClearSelection = () => {
    setCapturedImages([]);
    setGeneratedImageUrls([]);
    setError(null);
    stopCamera();
  };

  const handleRemoveCapturedImage = (idToRemove: string) => {
    setCapturedImages(prev => prev.filter(image => image.id !== idToRemove));
  };


  const handleGenerate = useCallback(async () => {
    if (!prompt || capturedImages.length === 0) {
      setError("At least one source image and a prompt are required.");
      return;
    }

    setIsLoading(true);
    setError(null);
    setGeneratedImageUrls([]);

    try {
      const results = await Promise.all(
        capturedImages.map(image => editImageWithPrompt(image.url, prompt))
      );
      
      const successfulUrls = results.map(r => r.imageUrl).filter((url): url is string => url !== null);
      
      if (successfulUrls.length > 0) {
        const watermarkedUrls = await Promise.all(
          successfulUrls.map(url => addWatermark(url))
        );

        setGeneratedImageUrls(watermarkedUrls);
        
        const imageBlobs = watermarkedUrls.map(url => dataURLtoBlob(url));
        await addImages(imageBlobs);
        
        const newObjectUrls = imageBlobs.map(blob => URL.createObjectURL(blob));
        setGalleryImages(prevImages => [...newObjectUrls, ...prevImages]);
      }
      
      if (successfulUrls.length < capturedImages.length) {
         setError(`Successfully generated ${successfulUrls.length} of ${capturedImages.length} images. Some may have failed.`);
      } else if (successfulUrls.length === 0) {
        setError("The model did not return any images. Try a different prompt or pictures.");
      }

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An unknown error occurred.";
      setError(`Generation failed: ${errorMessage}`);
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, [prompt, capturedImages]);

  const handleToggleGallery = () => setIsGalleryOpen(!isGalleryOpen);
  const handleSelectImage = (imageUrl: string) => setSelectedGalleryImage(imageUrl);
  const handleCloseImageModal = () => setSelectedGalleryImage(null);
  
  const handleClearGallery = async () => {
    if (window.confirm("Are you sure you want to delete all images from your gallery? This cannot be undone.")) {
      try {
        await clearImages();
        galleryImages.forEach(url => URL.revokeObjectURL(url));
        setGalleryImages([]);
      } catch (err) {
        setError('Failed to clear the gallery.');
        console.error(err);
      }
    }
  };

  const handleDownload = (imageUrl: string) => {
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `ai-portrait-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-gray-900 font-sans">
      <Header onToggleGallery={handleToggleGallery} galleryImageCount={galleryImages.length} />
      <main className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Source Panel */}
          <div className="bg-gray-800/50 p-6 rounded-2xl border border-gray-700 flex flex-col space-y-4 shadow-2xl shadow-indigo-900/20">
            <h2 className="text-xl font-bold text-indigo-300 text-center">Source Image(s)</h2>
            <div className="flex-grow flex flex-col items-center justify-center min-h-[400px]">
              {isCameraOpen && (
                <div className="w-full flex flex-col items-center space-y-4">
                  <div className="w-full aspect-square bg-black rounded-lg overflow-hidden">
                    <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover"></video>
                    <canvas ref={canvasRef} className="hidden"></canvas>
                  </div>
                  <button onClick={handleTakePicture} className="bg-green-600 text-white font-bold py-3 px-6 rounded-lg hover:bg-green-500 transition-all duration-300 transform hover:scale-105 flex items-center justify-center space-x-2">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                    <span>Snap Picture</span>
                  </button>
                </div>
              )}
              {capturedImages.length > 0 && !isCameraOpen && (
                <div className="w-full flex flex-col space-y-4">
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 bg-gray-900/30 p-2 rounded-lg">
                    {capturedImages.map(image => (
                      <div key={image.id} className="relative group aspect-square">
                        <img src={image.url} alt="Captured for editing" className="w-full h-full object-cover rounded-md" />
                        <button 
                          onClick={() => handleRemoveCapturedImage(image.id)} 
                          className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity focus:opacity-100"
                          aria-label="Remove image"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                        </button>
                      </div>
                    ))}
                  </div>
                   <div className="flex space-x-2 text-sm">
                      <button onClick={handleOpenCamera} className="flex-1 bg-indigo-800/50 text-indigo-200 font-semibold py-2 px-3 rounded-lg hover:bg-indigo-800/80 transition-all duration-300">Add from Camera</button>
                      <button onClick={handleBrowseClick} className="flex-1 bg-gray-700/50 text-gray-200 font-semibold py-2 px-3 rounded-lg hover:bg-gray-700/80 transition-all duration-300">Add from Computer</button>
                  </div>
                  <div>
                    <label htmlFor="prompt" className="block text-sm font-medium text-indigo-300 mb-2">Editing Instructions</label>
                    <textarea
                      id="prompt"
                      rows={3}
                      className="w-full bg-gray-900/70 border border-gray-600 rounded-lg p-3 text-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition duration-200"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Describe the edits you want..."
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-indigo-300">Prompt Suggestions</label>
                    <div className="flex flex-wrap gap-2">
                      {promptTemplates.map((template) => (
                        <button
                          key={template.name}
                          onClick={() => setPrompt(template.prompt)}
                          className="bg-gray-700/50 text-gray-200 text-xs font-semibold py-1 px-3 rounded-full hover:bg-gray-700/80 transition-all duration-300"
                          aria-label={`Apply ${template.name} style prompt`}
                        >
                          {template.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex space-x-4 pt-2">
                    <button onClick={handleClearSelection} className="w-full bg-gray-600 text-white font-bold py-3 px-4 rounded-lg hover:bg-gray-500 transition-all duration-300">Clear All</button>
                    <button
                      onClick={handleGenerate}
                      disabled={isLoading || !prompt}
                      className="w-full bg-indigo-600 text-white font-bold py-3 px-4 rounded-lg hover:bg-indigo-500 disabled:bg-gray-600 disabled:cursor-not-allowed transition-all duration-300 flex items-center justify-center space-x-2 shadow-lg shadow-indigo-500/30"
                    >
                      {isLoading ? (
                        <><Spinner /><span>Enhancing...</span></>
                      ) : (
                        <><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"></path></svg><span>Enhance {capturedImages.length} Portrait{capturedImages.length > 1 ? 's' : ''}</span></>
                      )}
                    </button>
                  </div>
                </div>
              )}
              {capturedImages.length === 0 && !isCameraOpen && (
                <div className="text-center text-gray-400">
                  <svg className="w-16 h-16 mx-auto mb-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                  <h3 className="text-lg font-semibold mb-2">Start with a Photo</h3>
                  <p className="text-sm mb-4">Use your camera or upload image(s) to begin.</p>
                  <div className="flex flex-col sm:flex-row gap-4 justify-center">
                    <button onClick={handleOpenCamera} className="bg-indigo-600 text-white font-bold py-3 px-6 rounded-lg hover:bg-indigo-500 transition-all duration-300 transform hover:scale-105 flex items-center justify-center space-x-2">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                        <span>Take Picture</span>
                    </button>
                    <button onClick={handleBrowseClick} className="bg-gray-700 text-white font-bold py-3 px-6 rounded-lg hover:bg-gray-600 transition-all duration-300 transform hover:scale-105 flex items-center justify-center space-x-2">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path></svg>
                        <span>Browse from Computer</span>
                    </button>
                  </div>
                  <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileChange}
                      accept="image/png, image/jpeg, image/webp"
                      className="hidden"
                      aria-hidden="true"
                      multiple
                  />
                </div>
              )}
            </div>
          </div>
          {/* Output Panel */}
          <div className="bg-gray-800/50 p-6 rounded-2xl border border-gray-700 flex flex-col items-center justify-center shadow-2xl shadow-indigo-900/20">
            {isLoading ? (
              <div className="text-center"><Spinner /><p className="mt-4 text-lg text-indigo-300">Applying AI magic...</p><p className="text-sm text-gray-400">This may take a moment.</p></div>
            ) : error ? (
              <div className="text-center text-red-400 p-4 bg-red-900/20 rounded-lg"><h3 className="font-bold mb-2">An Error Occurred</h3><p className="text-sm">{error}</p></div>
            ) : generatedImageUrls.length > 0 ? (
                <div className="w-full h-full overflow-y-auto">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {generatedImageUrls.map((url, index) => (
                            <div key={index} className="relative group aspect-square bg-black/20 rounded-lg">
                                <img src={url} alt={`Generated portrait ${index + 1}`} className="object-contain h-full w-full" />
                                <button 
                                  onClick={() => handleDownload(url)}
                                  className="absolute bottom-2 right-2 bg-indigo-600 text-white font-semibold py-1 px-3 rounded-lg hover:bg-indigo-500 transition-all duration-300 opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center space-x-1"
                                  aria-label="Download image"
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path></svg>
                                  <span>Download</span>
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
              <div className="text-center text-gray-400">
                <svg className="w-16 h-16 mx-auto mb-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
                <h3 className="text-lg font-semibold">Your Enhanced Portrait(s) Will Appear Here</h3><p className="text-sm">Provide one or more images and some instructions to get started.</p>
              </div>
            )}
          </div>
        </div>
      </main>
      
      {isGalleryOpen && (
        <div className="fixed inset-0 bg-black/80 z-40 flex items-center justify-center p-4" onClick={handleToggleGallery}>
          <div className="bg-gray-800 rounded-2xl p-6 max-w-6xl w-full max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4 pb-4 border-b border-gray-700">
              <h2 className="text-2xl font-bold text-indigo-300">Image Gallery</h2>
              <div className="flex items-center space-x-4">
                {galleryImages.length > 0 && (
                   <button onClick={handleClearGallery} className="bg-red-600 text-white font-semibold py-2 px-4 rounded-lg hover:bg-red-500 transition-colors">Clear All</button>
                )}
                <button onClick={handleToggleGallery} className="bg-gray-600 text-white p-2 rounded-full hover:bg-gray-500 transition-colors" aria-label="Close gallery">
                   <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                </button>
              </div>
            </div>
            {galleryImages.length > 0 ? (
              <div className="overflow-y-auto">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {galleryImages.map((imgUrl, index) => (
                    <div key={index} className="aspect-square bg-gray-700 rounded-lg overflow-hidden cursor-pointer group" onClick={() => handleSelectImage(imgUrl)}>
                      <img src={imgUrl} alt={`Generated image ${index + 1}`} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex-grow flex items-center justify-center">
                <p className="text-center text-gray-400 py-8">Your gallery is empty. Generate some images to see them here.</p>
              </div>
            )}
          </div>
        </div>
      )}
      
      {selectedGalleryImage && (
        <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4 cursor-pointer" onClick={handleCloseImageModal}>
          <div className="relative max-w-5xl max-h-[90vh]">
            <button onClick={handleCloseImageModal} className="absolute -top-2 -right-2 z-10 bg-white/20 text-white rounded-full p-2 hover:bg-white/30 backdrop-blur-sm transition-colors" aria-label="Close image view">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
            </button>
            <img src={selectedGalleryImage} alt="Selected gallery image" className="object-contain w-full h-full max-w-full max-h-[90vh] rounded-lg shadow-2xl" />
          </div>
        </div>
      )}
    </div>
  );
};

export default App;