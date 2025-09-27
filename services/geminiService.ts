import { GoogleGenAI, Modality } from "@google/genai";

const API_KEY = process.env.API_KEY;

if (!API_KEY) {
  throw new Error("API_KEY environment variable is not set.");
}

const ai = new GoogleGenAI({ apiKey: API_KEY });

interface EditedImageResult {
  imageUrl: string | null;
}

export const editImageWithPrompt = async (
  base64ImageData: string,
  prompt: string
): Promise<EditedImageResult> => {
  try {
    const model = 'gemini-2.5-flash-image-preview';
    const mimeType = 'image/png';

    // The Gemini API expects the base64 string without the data URI prefix
    const pureBase64 = base64ImageData.startsWith('data:') 
      ? base64ImageData.split(',')[1] 
      : base64ImageData;

    const imagePart = {
      inlineData: {
        data: pureBase64,
        mimeType,
      },
    };

    const textPart = {
      text: prompt,
    };

    const response = await ai.models.generateContent({
      model,
      contents: { parts: [imagePart, textPart] },
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
      },
    });

    const imagePartFromResponse = response.candidates?.[0]?.content?.parts?.find(
      (part) => part.inlineData
    );

    let imageUrl: string | null = null;
    if (imagePartFromResponse?.inlineData) {
      const base64ImageBytes = imagePartFromResponse.inlineData.data;
      imageUrl = `data:${imagePartFromResponse.inlineData.mimeType};base64,${base64ImageBytes}`;
    }

    return { imageUrl };
  } catch (error) {
    console.error("Error editing image with Gemini:", error);
    if (error instanceof Error) {
        throw new Error(`Gemini API Error: ${error.message}`);
    }
    throw new Error("An unknown error occurred while contacting the Gemini API.");
  }
};
