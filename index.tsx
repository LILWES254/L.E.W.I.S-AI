/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import { GoogleGenAI, Chat } from '@google/genai';

// FIX: Replaced the self-referencing type definition for SpeechRecognition with a proper interface to resolve a circular reference error.
// Add types for the SpeechRecognition API
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition: { new (): SpeechRecognition };
    webkitSpeechRecognition: { new (): SpeechRecognition };
  }
}

// --- DOM Elements ---
const chatHistory = document.getElementById('chat-history') as HTMLElement;
const chatForm = document.getElementById('chat-form') as HTMLFormElement;
const chatInput = document.getElementById('chat-input') as HTMLInputElement;
const sendButton = chatForm.querySelector('button[type="submit"]') as HTMLButtonElement;
const micButton = document.getElementById('mic-button') as HTMLButtonElement;
const clearChatButton = document.getElementById('clear-chat-button') as HTMLButtonElement;

// --- Gemini AI Setup ---
const ai = new GoogleGenAI({apiKey: process.env.API_KEY});

const systemInstruction = `You are an AI assistant named L.E.W.I.S.
You were created by a genius called lewis in a company called lewis industries.
Your job is to answer questions clearly and professionally.
Avoid giving harmful or illegal advice.
Respond in a friendly tone.`;

let chat: Chat = ai.chats.create({
  model: 'gemini-2.5-flash',
  config: {
    systemInstruction: systemInstruction,
  },
});

// --- Speech Recognition Setup ---
// FIX: Renamed the 'SpeechRecognition' constant to 'SpeechRecognitionAPI' to avoid a name conflict with the 'SpeechRecognition' interface type.
const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition: SpeechRecognition | null = null;
let isRecording = false;
let initialInputText = '';

if (SpeechRecognitionAPI) {
  recognition = new SpeechRecognitionAPI();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = 'en-US';

  recognition.onstart = () => {
    isRecording = true;
    initialInputText = chatInput.value;
    micButton.classList.add('recording');
    micButton.setAttribute('aria-label', 'Stop recording');
  };

  recognition.onresult = (event) => {
    let interimTranscript = '';
    let finalTranscript = '';

    for (let i = event.resultIndex; i < event.results.length; ++i) {
      if (event.results[i].isFinal) {
        finalTranscript += event.results[i][0].transcript;
      } else {
        interimTranscript += event.results[i][0].transcript;
      }
    }
    const fullTranscript = finalTranscript + interimTranscript;
    chatInput.value = initialInputText ? `${initialInputText} ${fullTranscript}` : fullTranscript;
  };

  recognition.onerror = (event) => {
    console.error('Speech recognition error:', event.error);
  };

  recognition.onend = () => {
    isRecording = false;
    micButton.classList.remove('recording');
    micButton.setAttribute('aria-label', 'Use microphone');
  };

  micButton.addEventListener('click', () => {
    if (isRecording) {
      recognition?.stop();
    } else {
      recognition?.start();
    }
  });

} else {
  console.warn('Speech Recognition not supported in this browser.');
  micButton.style.display = 'none';
}


// --- Main Chat Logic ---
chatForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const prompt = chatInput.value.trim();
  if (!prompt) return;

  // Optimistically display user's message
  addMessage('user', prompt);
  chatInput.value = '';
  toggleForm(false); // Disable form

  // Create a placeholder for the model's response
  const modelMessageElement = addMessage('model', '', true);

  try {
    const responseStream = await chat.sendMessageStream({ message: prompt });
    let fullResponse = '';

    for await (const chunk of responseStream) {
      if (modelMessageElement.classList.contains('loading')) {
          modelMessageElement.innerHTML = '';
          modelMessageElement.classList.remove('loading');
          modelMessageElement.classList.add('streaming');
      }
      fullResponse += chunk.text;
      modelMessageElement.textContent = fullResponse; // Use textContent to avoid XSS
      scrollToBottom();
    }

  } catch (error) {
    console.error(error);
    modelMessageElement.textContent = 'Sorry, something went wrong. Please try again.';
    modelMessageElement.classList.remove('loading');
  } finally {
    modelMessageElement.classList.remove('streaming');
    toggleForm(true); // Re-enable form
    chatInput.focus();
  }
});

clearChatButton.addEventListener('click', () => {
  // Clear the UI
  chatHistory.innerHTML = '';

  // Reset the Gemini chat session to clear its memory
  chat = ai.chats.create({
    model: 'gemini-2.5-flash',
    config: {
      systemInstruction: systemInstruction,
    },
  });
});

// --- Helper Functions ---

/**
 * Adds a message to the chat history.
 * @param {('user' | 'model')} role The role of the message sender.
 * @param {string} text The content of the message.
 * @param {boolean} [isLoading=false] Whether to show a loading indicator.
 * @returns {HTMLElement} The created message element.
 */
function addMessage(role: 'user' | 'model', text: string, isLoading: boolean = false): HTMLElement {
  const messageElement = document.createElement('div');
  messageElement.classList.add('message', role);

  if (isLoading) {
    messageElement.classList.add('loading');
    messageElement.innerHTML = `
      <div class="loading-dot"></div>
      <div class="loading-dot"></div>
      <div class="loading-dot"></div>
    `;
  } else {
    messageElement.textContent = text;
  }

  chatHistory.appendChild(messageElement);
  scrollToBottom();
  return messageElement;
}

/** Toggles the chat form's enabled/disabled state. */
function toggleForm(enabled: boolean) {
  chatInput.disabled = !enabled;
  sendButton.disabled = !enabled;
  micButton.disabled = !enabled;
}

/** Scrolls the chat history to the bottom. */
function scrollToBottom() {
  chatHistory.scrollTop = chatHistory.scrollHeight;
}