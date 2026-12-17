# Trilha sonora

**Circuito** é uma composição instrumental eletrônica de 72 segundos criada para a demonstração do reHard. O gerador sintetiza os instrumentos e a percussão em código, com ondas oscilatórias e ruído determinístico. A gravação usa síntese original em todas as faixas.

A composição, a gravação gerada e o código de síntese são disponibilizados sob CC0 1.0 Universal, na medida em que incidam direitos sobre esses materiais. A declaração cobre a trilha e seu gerador. [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/deed.pt-br)

O arranjo está a 120 BPM. Os cortes aos 0, 4, 10, 18, 28, 34, 44, 54, 62 e 66 segundos coincidem com o início de um compasso. A saída perde intensidade gradualmente de 70 a 72 segundos.

Para gerar o WAV de 48 kHz, PCM de 16 bits e dois canais, execute este comando em `media/product-demo`.

```sh
node audio/generate.mjs
```

O arquivo é gravado em `public/audio/soundtrack.wav`.
