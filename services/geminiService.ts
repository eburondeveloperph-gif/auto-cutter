import { GoogleGenAI, Type } from "@google/genai";
import { TranscriptionResult, AnalysisConfig } from "../types";

const API_KEY = process.env.API_KEY || '';

const ai = new GoogleGenAI({ apiKey: API_KEY });

export const analyzeAudio = async (base64Audio: string, mimeType: string, config: AnalysisConfig): Promise<TranscriptionResult> => {
  try {
    const prompt = `
      Analyze this audio. Identify different speakers (e.g., Speaker 1, Speaker 2). 
      
      Configuration:
      ${config.removeFillers ? "- EXCLUDE segments that contain only filler words like 'um', 'uh', 'hmm', 'er'." : ""}
      ${config.noiseReduction ? "- EXCLUDE segments that are purely background noise, static, or non-speech artifacts." : ""}
      
      Return a JSON object containing a 'segments' array. 
      Each segment must have:
      - 'speaker': string (e.g., 'Speaker 1')
      - 'start': number (in seconds)
      - 'end': number (in seconds)
      - 'text': string (the spoken content)
      
      Ensure precise timestamps.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Audio,
            },
          },
          {
            text: prompt,
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            segments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  speaker: { type: Type.STRING },
                  start: { type: Type.NUMBER },
                  end: { type: Type.NUMBER },
                  text: { type: Type.STRING }
                },
                required: ["speaker", "start", "end", "text"]
              }
            }
          }
        }
      }
    });

    const text = response.text;
    if (!text) {
      throw new Error("No response from Gemini");
    }

    const result = JSON.parse(text) as TranscriptionResult;
    return result;
  } catch (error) {
    console.error("Gemini Analysis Error:", error);
    throw error;
  }
};