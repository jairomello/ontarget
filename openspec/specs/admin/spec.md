# admin Specification

## Purpose

Define a administração da plataforma: console do administrador com gestão de usuários, papéis e permissões, e a base para tenants, autenticação, IA, MCP, integrações e observabilidade.

## Requirements

### Requirement: Console de administração
O sistema SHALL oferecer uma área de administração em rota própria, acessível apenas a administradores, com navegação por seções (Visão geral, Usuários, Permissões, Tenants, Autenticação, IA, MCP, Integrações e Observabilidade).

#### Scenario: Entrada para o administrador
- **WHEN** um administrador acessa a visão geral de projetos ou o menu de perfil
- **THEN** encontra a entrada para a administração e alcança o console

#### Scenario: Membro sem acesso
- **WHEN** um usuário membro tenta abrir a administração pela rota ou pela API
- **THEN** a interface mostra acesso restrito e a API responde 403

### Requirement: Gestão de usuários
O sistema SHALL permitir ao administrador listar os usuários, convidar novos com papel definido, trocar o papel, editar nome e e-mail, trocar a foto, ativar/desativar a conta, ver o último acesso e redefinir senhas, exibindo a senha temporária gerada uma única vez.

#### Scenario: Convite
- **WHEN** o administrador convida um usuário com e-mail, nome e papel
- **THEN** a conta é criada com senha temporária, exibida uma única vez, e aparece na lista

#### Scenario: Reset de senha
- **WHEN** o administrador redefine a senha de um usuário
- **THEN** uma senha temporária nova é exibida uma única vez e a anterior deixa de valer

#### Scenario: Troca de papel
- **WHEN** o administrador alterna o papel entre administrador e membro
- **THEN** o acesso do usuário muda na próxima requisição, sem relogin

#### Scenario: Edição de cadastro
- **WHEN** o administrador corrige o nome ou o e-mail de um usuário
- **THEN** os dados passam a valer imediatamente, com e-mail duplicado recusado

#### Scenario: Conta desativada
- **WHEN** o administrador desativa uma conta
- **THEN** o usuário não consegue entrar, mesmo com a senha correta, até ser reativado

#### Scenario: Último acesso
- **WHEN** o administrador abre a lista de usuários
- **THEN** cada linha mostra a data do último acesso ou "nunca"

### Requirement: Papéis e permissões
O sistema SHALL manter dois papéis — administrador e membro — com a superfície de administração restrita a administradores no servidor, independentemente do que a interface exiba.

#### Scenario: Guarda no servidor
- **WHEN** um membro chama qualquer rota de administração
- **THEN** a resposta é 403, mesmo que a chamada não passe pela interface
