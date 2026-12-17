# Spec Delta

## ADDED Requirements

### Requirement: Acabamento da grade de fundo e vínculos
O Gantt SHALL exibir grade de fundo discreta, com divisões principais em tom mais forte que as
linhas menores, e vínculos legíveis com trajetos, espessura de 1,5 px e marcadores preservados,
mantendo distintos os estados de vínculo válido, inválido e prévia.

#### Scenario: Grade discreta
- **WHEN** o Gantt é exibido em qualquer escala
- **THEN** as linhas menores são discretas e as divisões principais usam tom mais forte, preservando o calendário real com feriados e períodos não úteis

#### Scenario: Vínculos legíveis
- **WHEN** vínculos entre tarefas são exibidos
- **THEN** trajetos, espessura e marcadores permanecem os mesmos, com os estados válido, inválido e prévia distinguíveis

### Requirement: Acabamento das barras no estilo Plano
O estilo Plano SHALL usar cantos de 4–5 px nas tarefas comuns, brilho reduzido no tema escuro e
proporção de progresso preservada, sem aplicar arredondamento genérico a marcos, resumos,
placeholders e tarefas manuais e sem recortar alças ou pontas.

#### Scenario: Cantos e categorias preservadas
- **WHEN** o estilo Plano está ativo
- **THEN** tarefas comuns têm cantos de 4–5 px e marcos, resumos, placeholders e tarefas manuais mantêm suas formas distintas

#### Scenario: Tema escuro
- **WHEN** o tema escuro está ativo
- **THEN** o brilho das barras é reduzido, preservando contorno, estados e a distinção entre estilos de barra

#### Scenario: Progresso e criticidade
- **WHEN** uma barra exibe progresso parcial ou total
- **THEN** a proporção calculada é preservada com a convenção de progresso verde e a criticidade permanece visível mesmo com a barra preenchida

### Requirement: Rótulos legíveis nas barras
O Gantt SHALL manter os rótulos de nome das tarefas legíveis sobre as duas partes da barra,
preservando os limiares de exibição existentes e a posição do nome de marcos, sem alterar as
dimensões do rótulo.

#### Scenario: Texto sobre as duas partes
- **WHEN** o nome da tarefa é exibido sobre a barra
- **THEN** o texto permanece legível sobre a parte preenchida e sobre a parte restante

#### Scenario: Limiares preservados
- **WHEN** a barra cruza os limiares de exibição do rótulo
- **THEN** o comportamento de exibição é o mesmo da referência, inclusive para nomes de marcos
