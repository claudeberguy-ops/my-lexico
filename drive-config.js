'use strict';
/* Configuração pública do Google Drive direto.
   Client IDs OAuth são identificadores públicos, não senhas.
   Projeto Google Cloud: My Lexico (my-lexico), Drive API ativada.
   OAuth External em Production. Android usa redirect reverso do client ID
   (com.googleusercontent.apps.<id>:/oauth2redirect).
   Escopo usado pelo app: https://www.googleapis.com/auth/drive.file
   Pasta visível no Drive da pessoa: My Lexico. */
window.MY_LEXICO_DRIVE_CONFIG = Object.freeze({
  webClientId: '1086062267962-l8tqk9l2f5tnj45avqolno59qpedb8pl.apps.googleusercontent.com',
  androidClientId: '1086062267962-c3547meuth2bspt6hbjchl1ft6smepis.apps.googleusercontent.com',
  folderName: 'My Lexico',
  backupFileName: 'my-lexico-backup.json',
  scope: 'https://www.googleapis.com/auth/drive.file',
  oauthStatus: 'production'
});
