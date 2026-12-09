# Especificação de Segurança Firestore (Phase 0 TDD)

## 1. Invariantes de Dados
1. Nenhum usuário não autenticado pode ler ou gravar qualquer documento.
2. Usuários não verificados (`email_verified != true`) não podem gravar documentos.
3. Um usuário só pode acessar `/users/{userId}` e suas subcoleções se `request.auth.uid == userId` (ou se for admin verificado).
4. Usuários comuns não podem auto-atribuir `role: "admin"` na criação ou atualização de perfil.
5. Campos imutáveis (`uid`, `ownerId`, `createdAt`) não podem ser alterados após a criação.
6. Todos os timestamps (`createdAt`, `updatedAt`) devem igualar `request.time`.
7. Arrays são estritamente limitados (`draws.size() <= 500`, `dezenas.size() >= 6 && dezenas.size() <= 20`).
8. Campos de texto respeitam limites rígidos de tamanho (`maxLength`) e regex de ID (`^[a-zA-Z0-9_\\-]+$`).

## 2. Dirty Dozen Payloads (Devem retornar PERMISSION_DENIED)
1. Leitura anônima em `/users/u1/favorites/f1`.
2. Criação de `/users/u1` com `role: "admin"` por usuário comum.
3. Shadow Update em `/users/u1` adicionando campo extra `isSuperUser: true`.
4. Spoofing de `ownerId` em `/users/u1/favorites/f1` com `ownerId: "u2"`.
5. Escrita por usuário com `email_verified: false`.
6. Timestamp forjado no passado (`createdAt: "2020-01-01T00:00:00Z"`).
7. ID de documento malicioso com tamanho > 128 chars ou caracteres inválidos (`../admin`).
8. Lista `dezenas` com menos de 6 dezenas (`[1, 2, 3]`).
9. Lista `dezenas` com mais de 20 dezenas (21 elementos).
10. Lista `draws` em `drawChunks` excedendo 500 itens.
11. Atualização de `createdAt` ou `ownerId` em um favorito existente.
12. Query `list` sem escopo de proprietário por usuário diferente de `userId`.
