import { Alert, Platform } from 'react-native';

export async function appendFileToFormData(
  formData: FormData,
  fieldName: string,
  fileObj: { uri: string; name?: string; type?: string }
) {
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
    } as any);
  }
}

export function showAlert(title: string, message = '') {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message ? `${title}\n\n${message}` : String(title || ''));
    return;
  }
  Alert.alert(title, message);
}

export function showConfirm(
  title: string,
  message: string,
  onConfirm: () => void,
  confirmText = 'Confirmar'
) {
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
