# mcp-oauth Specification

## Purpose

Define a autenticação OAuth 2.1 do MCP: registro dinâmico de clientes, consentimento do usuário, tokens opacos com PKCE e rotação de refresh, e o gerenciamento das conexões por recurso (MCP geral ou de um projeto).

## Requirements

### Requirement: Authorization Server OAuth 2.1
O sistema SHALL atuar como authorization server do MCP com authorization code + PKCE S256, registro dinâmico de clientes (RFC 7591), metadados descobríveis (RFC 8414/9728) e recurso por URL (RFC 8707).

#### Scenario: Descoberta pelo cliente
- **WHEN** um cliente MCP recebe 401 ao conectar
- **THEN** o cabeçalho aponta o resource metadata e o cliente completa o fluxo sozinho (registro, autorização e token)

#### Scenario: PKCE obrigatório
- **WHEN** o cliente troca o código sem PKCE S256 válido
- **THEN** a troca é recusada

### Requirement: Consentimento explícito
O sistema SHALL exigir sessão humana para autorizar, mostrando app, conta, recurso e escopos; o código só é emitido após aprovação, e a negação devolve `access_denied` ao cliente.

#### Scenario: Aprovação
- **WHEN** o usuário aprova a conexão
- **THEN** o código de autorização é emitido e devolvido ao redirect_uri registrado

### Requirement: Recurso por URL
O sistema SHALL emitir tokens por recurso: o token do MCP geral serve ao portfólio, e o token do projeto só serve àquele projeto (a rota geral o recusa).

#### Scenario: Audiência do token
- **WHEN** um token emitido para `/mcp/projects/:id` é usado em `/mcp`
- **THEN** a resposta é 401

### Requirement: Tokens com rotação e revogação
O sistema SHALL guardar apenas hashes dos tokens, rotacionar o refresh a cada uso (reuso fora da janela de graça revoga a conexão) e permitir revogar a conexão inteira pela interface ou pela revogação RFC 7009.

#### Scenario: Vazamento de refresh
- **WHEN** um refresh já usado é reenviado fora da janela de tolerância
- **THEN** a conexão inteira é revogada e todos os tokens deixam de valer

#### Scenario: Gerenciamento pelo usuário
- **WHEN** o usuário abre as conexões do perfil
- **THEN** vê app, recurso, escopos e última utilização, e pode revogar cada conexão

### Requirement: Escopos limitados
O sistema SHALL conceder apenas os escopos pedidos (`read`, `write`, `admin`), nunca ampliando o que o usuário aprovante tem — o papel no projeto continua valendo em cada chamada.

#### Scenario: Herança de permissão
- **WHEN** um usuário com papel de leitor aprova um pedido com escopo `write`
- **THEN** operações de escrita continuam bloqueadas para a conexão
