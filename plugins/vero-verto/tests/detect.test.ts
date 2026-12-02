import { describe, expect, test } from 'claude-code/testing'

import { guessLanguage, isProse, looksSecret } from '../hooks/detect'

describe('worth a band', () => {
  const prose = [
    'The build failed because the cache was stale.',
    'Edit src/hooks/register.tsx to add the new hook, then run the tests again.',
    'Sprawdź, czy plik konfiguracyjny istnieje.',
    'Три слова здесь',
    '这个函数会在启动时读取配置文件。',
    'テストはすべて成功しました。',
    'A list:\n• first item here\n• second item here',
  ]
  for (const text of prose) test(`yes: ${JSON.stringify(text.slice(0, 40))}`, () => expect(isProse(text)).toBe(true))

  const not = [
    '',
    '   ',
    '/home/dmitry/VeroVerto/plugins/vero-verto/hooks/register.tsx',
    'https://github.com/GomelHawk/VeroVerto/actions',
    'cc9be63a1f',
    'toolu_01ABCdef',
    'two words',
    'const fooBar = baz_qux(x);',
    'if (a) { return b[0] }\nelse { throw new Error(c) }',
    '$ npm test\n> vero@1.0.0 test\n$ ls -la',
    'getUserName setUserName parseConfig loadFile',
    'user_id account_id created_at',
  ]
  for (const text of not) test(`no: ${JSON.stringify(text.slice(0, 40))}`, () => expect(isProse(text)).toBe(false))
})

describe('the language a text is in', () => {
  const sure: [string, string][] = [
    ['The build failed because the cache was stale and the tests could not find it.', 'EN'],
    ['Sprawdź, czy plik konfiguracyjny istnieje i czy jest poprawny, a potem uruchom testy.', 'PL'],
    ['Die Datei ist nicht vorhanden, und das Programm kann sie auch nicht öffnen.', 'DE'],
    ['Le fichier est introuvable et le programme ne peut pas le lire pour le moment.', 'FR'],
    ['El archivo no está en la carpeta y el programa no puede abrirlo, ¿qué hacemos?', 'ES'],
    ['Файл не найден, и программа не может его открыть, потому что это не тот путь.', 'RU'],
    ['Файл не знайдено, і програма не може його відкрити, бо це не той шлях, що є.', 'UK'],
    ['Το αρχείο δεν βρέθηκε στον φάκελο.', 'EL'],
    ['הקובץ לא נמצא בתיקייה הזאת.', 'HE'],
    ['这个函数会在启动时读取配置文件。', 'ZH'],
    ['この関数は起動時に設定ファイルを読み込みます。', 'JA'],
    ['이 함수는 시작할 때 설정 파일을 읽습니다.', 'KO'],
    ['الملف غير موجود في هذا المجلد الآن.', 'AR'],
  ]
  for (const [text, code] of sure) test(`${code}: ${text.slice(0, 30)}`, () => expect(guessLanguage(text)).toBe(code))

  const unsure = [
    'OK fine',
    'I visited Łódź',
    'Hello Welt',
    'Lorem ipsum dolor sit amet consectetur adipiscing elit',
  ]
  for (const text of unsure) test(`unsure: ${text}`, () => expect(guessLanguage(text)).toBe(undefined))

  // Danish and Norwegian share most of Swedish's short words, Slovak most of Czech's: a
  // sentence in one is never taken for the other (a guess too close to call hides nothing).
  const nordicSlavic: [string, string, string | undefined][] = [
    ['DA', 'Jeg har ikke tid i dag, men vi kan tale om det i morgen efter frokost.', undefined],
    ['DA', 'Det er meget koldt udenfor, så du skal tage en varm jakke på, når du går.', undefined],
    ['DA', 'Filen blev ikke fundet, og programmet kan ikke åbne den, fordi stien er forkert.', undefined],
    ['NO', 'Det er veldig kaldt ute, så du må ta på deg en varm jakke når du går.', undefined],
    ['NO', 'Filen ble ikke funnet, og programmet kan ikke åpne den fordi stien er feil.', undefined],
    ['SV', 'Filen hittades inte, och programmet kan inte öppna den eftersom sökvägen är fel.', 'SV'],
    ['SK', 'Súbor sa nenašiel a program ho nemôže otvoriť, pretože cesta nie je správna.', 'SK'],
    ['SK', 'Dnes nemám čas, ale zajtra sa o tom môžeme porozprávať po obede.', undefined],
    ['CS', 'Soubor nebyl nalezen a program ho nemůže otevřít, protože cesta není správná.', 'CS'],
    ['CS', 'Dnes nemám čas, ale zítra si o tom můžeme promluvit po obědě.', 'CS'],
  ]
  for (const [lang, text, code] of nordicSlavic) {
    test(`${lang} is never taken for its neighbour: ${text.slice(0, 30)}`, () => expect(guessLanguage(text)).toBe(code))
  }
})

describe('never offered: a secret', () => {
  const secrets = [
    '-----BEGIN OPENSSH PRIV' + 'ATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQ\n-----END OPENSSH PRIV' + 'ATE KEY-----',
    'export DB_PASSWORD=hunter2 and then start the server again',
    'password: "c0rrect-h0rse" is what the config file says here',
    'Use this api_key: 8f14e45fceea167a5a36dedd4bea2543 for the staging environment',
    '"token": "a1b2c3d4e5f6", and the rest of the settings follow',
    'connect to postgres://admin:s3cret@db.example.com:5432/app from the app server',
    'the key sk-' + 'proj-AbCdEfGhIjKlMnOpQrSt was printed in the log above',
    'AWS says AKIA' + 'IOSFODNN7EXAMPLE is the access key id for this user',
    'my token gh' + 'p_1234567890abcdefghijABCDEFGHIJ012345 still works today',
    'Authorization: Bearer eyJ' + 'hbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc for the call',
    'Here is the aws_secret_access_key = wJalr' + 'XUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY for the staging box',
    'Use these values in the config file\nAWS_SECRET_ACCESS_KEY: wJalr' + 'XUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY\nthen restart it',
    'Send the request with Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789ABCD and it should work',
    'curl it with Authorization: Basic YWRtaW46cGFzc3dvcmQxMjM= and see what comes back',
    'oauth token gh' + 'o_abcdefghijklmnopqrstuvwxyz0123456789 is the one for the app',
    'the user token gh' + 'u_abcdefghijklmnopqrstuvwxyz0123456789 belongs to the bot account',
    'the server token gh' + 's_abcdefghijklmnopqrstuvwxyz0123456789 came from the installation',
    'refresh with gh' + 'r_abcdefghijklmnopqrstuvwxyz0123456789 when the old one expires',
    'post it to https://hooks.slack.com/serv' + 'ices/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX when the build is done',
    'the live key sk_li' + 've_abcdefghijklmnopqrstuvwx should be rotated today',
    'the restricted key rk_li' + 've_abcdefghijklmnopqrstuvwx should be rotated today',
    'the api key AI' + 'zaSyA1234567890abcdefghijklmnopqrstuv works for maps',
    'set DB_PASS=Hunter2Hunter2 in the env and try again later today',
    'My password is Hunter2!x and please do not share it with anyone',
    'the pw is Tr0ub4dor&3 for the router in the hall',
    'the key is below, please keep it safe\nMII' + 'EvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj\nMzEfYyjiWA4R4/M2bS1GB4t7NXp98C3SC6dVMvDuictGeurT8jNbvJZHtCSuYEvu',
    'put this into your npmrc file //registry.npmjs.org/:_authToken=np' + 'm_abcdefghijklmnopqrstuvwxyz0123456789 and run it',
    'the connection string is Server=db.example.com;Database=prod;User Id=admin;Password=Hunter2Hunter2; and that works',
    'the response was {"access_token": "eyJ' + 'hbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"} from the server',
    'my new token github_' + 'pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz expires soon',
    'the client_secret = "s3cr3t-v4lue" goes into the form on the left',
    'in settings.py write SECRET_KEY = \'django-insecure-8f14e45fceea167a\' and save the file',
  ]
  for (const text of secrets) test(`secret: ${JSON.stringify(text.slice(0, 40))}`, () => expect(looksSecret(text)).toBe(true))

  const prose = [
    'The token: a history of how the word came to mean what it does today.',
    'Token: history matters more than the parser here, as the reply explains.',
    'Remember the secret: 42 is the answer, and the question is lost.',
    'The password field must not be empty, and the form says so in red.',
    'Store the API key in an environment variable, never in the repository.',
    'See https://example.com:8080/docs for the details of the token format.',
    'Ask the skeptic why the AKIA prefix matters for access keys at all.',
    'Secret: always test the edge cases first, then the happy path.',
    'the secret = love and patience, as my grandmother said',
    'Choose a password: something long with 12 or more characters is best.',
    'The password is wrong, so the login page shows the error again.',
    'Bearer tokens are sent in the Authorization header of each request.',
    'Basic authentication sends the user name and password on every call.',
    'Pass the token to the client, then the client passes it to the server.',
    'The access key and the secret key are two different things in AWS.',
    'Your password was changed 3 days ago, according to the account page.',
    'The Slack webhook posts a message to the channel when the build ends.',
    'Read the API key from the environment when the service starts up.',
  ]
  for (const text of prose) test(`prose: ${JSON.stringify(text.slice(0, 40))}`, () => expect(looksSecret(text)).toBe(false))
  for (const text of prose) test(`prose gets a band: ${JSON.stringify(text.slice(0, 40))}`, () => expect(isProse(text)).toBe(true))

  test('a megabyte made to make the patterns backtrack is looked at quickly', () => {
    const MB = 1_000_000
    const inputs = [
      'token:'.repeat(MB / 6),
      `token${' '.repeat(MB)}`,
      `password: ${'a'.repeat(MB)}`,
      `://${'a'.repeat(MB)}`,
      `://a:${'b:'.repeat(MB / 2)}`,
      `eyJ${'a'.repeat(MB)}`,
      ' eyJ'.repeat(MB / 4),
      'sk-'.repeat(MB / 3),
      '-'.repeat(MB),
      'aws_secret_'.repeat(MB / 11),
      `secret_${'a'.repeat(MB)}`,
      `secret${' '.repeat(MB)}`,
      'DB_PASS='.repeat(MB / 8),
      `token = "${'a'.repeat(MB)}`,
      'password is '.repeat(MB / 12),
      `password is ${'a'.repeat(MB)}`,
      'Bearer '.repeat(MB / 7),
      `Bearer ${'a'.repeat(MB)}`,
      'A'.repeat(MB),
      `${'Aa1'.repeat(26)}\n`.repeat(MB / 79),
      'hooks.slack.com/'.repeat(MB / 16),
      'sk_li' + 've_'.repeat(MB / 8),
    ]
    const started = Date.now()
    for (const text of inputs) looksSecret(text)
    expect(Date.now() - started).toBeLessThan(2000)
  })
})
