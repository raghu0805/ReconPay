import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'reconpay.auth.token';
const API_URL_KEY = 'reconpay.api.baseUrl';

export async function getStoredToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(TOKEN_KEY);
    }
    return null;
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setStoredToken(token: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (token) {
        window.sessionStorage.setItem(TOKEN_KEY, token);
      } else {
        window.sessionStorage.removeItem(TOKEN_KEY);
      }
    }
    return;
  }
  if (token) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }
}

export async function getStoredApiUrl(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(API_URL_KEY);
    }
    return null;
  }
  return SecureStore.getItemAsync(API_URL_KEY);
}

export async function setStoredApiUrl(url: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (url) {
        window.localStorage.setItem(API_URL_KEY, url);
      } else {
        window.localStorage.removeItem(API_URL_KEY);
      }
    }
    return;
  }
  if (url) {
    await SecureStore.setItemAsync(API_URL_KEY, url);
  } else {
    await SecureStore.deleteItemAsync(API_URL_KEY);
  }
}
