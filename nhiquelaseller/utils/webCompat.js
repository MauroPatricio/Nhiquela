import { Alert, Platform, Clipboard as RNClipboard } from 'react-native';

export async function appendFileToFormData(formData, fieldName, fileObj) {
  if (!formData || !fileObj?.uri) return;
  const fileName = fileObj.name || `upload_${Date.now()}.jpg`;
  const mimeType = fileObj.type || 'image/jpeg';

  if (Platform.OS === 'web') {
    const response = await fetch(fileObj.uri);
    const blob = await response.blob();
    if (typeof File !== 'undefined') {
      formData.append(fieldName, new File([blob], fileName, { type: blob.type || mimeType }));
    } else {
      formData.append(fieldName, blob, fileName);
    }
  } else {
    formData.append(fieldName, {
      uri: fileObj.uri,
      name: fileName,
      type: mimeType,
    });
  }
}

export function showAlert(title, message = '') {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message ? `${title}\n\n${message}` : String(title || ''));
    return;
  }
  Alert.alert(title, message);
}

export function showConfirm(title, message, onConfirm, confirmText = 'Confirmar') {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const ok = window.confirm(message ? `${title}\n\n${message}` : String(title || ''));
    if (ok && typeof onConfirm === 'function') onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancelar', style: 'cancel' },
    { text: confirmText, onPress: onConfirm },
  ]);
}

export async function copyToClipboard(text) {
  const str = String(text ?? '');
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(str);
    return;
  }
  RNClipboard.setString(str);
}
