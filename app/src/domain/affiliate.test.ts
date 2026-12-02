import { SELLERS, buildSellerUrl, isValidTemplate } from './affiliate';

const [ecp, gsf] = SELLERS;
const astra = { make: 'Vauxhall', model: 'Astra GTC' };

describe('buildSellerUrl', () => {
  it('uses the plain search link when no template is configured', () => {
    expect(buildSellerUrl(ecp, 'front brake discs', astra)).toBe(
      'https://www.eurocarparts.com/search?q=Vauxhall%20Astra%20GTC%20front%20brake%20discs',
    );
    expect(buildSellerUrl(gsf, 'wiper blades', null)).toBe(
      'https://www.gsfcarparts.com/search?q=wiper%20blades',
    );
  });

  it('uses a configured affiliate template, replacing every {q}', () => {
    const template = 'https://aff.example.com/click?id=123&dest=https%3A%2F%2Fshop%2F{q}&kw={q}';
    expect(buildSellerUrl(ecp, 'tyres', null, template)).toBe(
      'https://aff.example.com/click?id=123&dest=https%3A%2F%2Fshop%2Ftyres&kw=tyres',
    );
  });

  it('encodes characters that would break the URL', () => {
    expect(buildSellerUrl(ecp, 'disc & pad set #2', null)).toBe(
      'https://www.eurocarparts.com/search?q=disc%20%26%20pad%20set%20%232',
    );
  });

  it.each([['http://insecure.example.com/?q={q}'], ['https://no-placeholder.example.com/'], ['']])(
    'falls back to the default for a bad template %p',
    (template) => {
      expect(buildSellerUrl(gsf, 'battery', null, template)).toBe(
        'https://www.gsfcarparts.com/search?q=battery',
      );
    },
  );
});

it('isValidTemplate', () => {
  expect(isValidTemplate(undefined)).toBe(false);
  expect(isValidTemplate('https://x.example/{q}')).toBe(true);
});
