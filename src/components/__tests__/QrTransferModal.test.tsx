import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import jsQR from 'jsqr';
import { describe, it, expect, vi, afterEach } from 'vitest';
import QrTransferModal, { generateSecurePin } from '../QrTransferModal';
import { encryptEntryPayload } from '../../utils/qrCrypto';

vi.mock('jsqr', () => ({ default: vi.fn() }));

describe('QrTransferModal Component', () => {
  const mockEntry = {
    id: 'test-1',
    title: 'Test Entry',
    username: 'user1',
    password: 'password123',
    url: 'https://test.com',
    notes: 'sample note',
    category: 'General',
    created_at: 1000,
    updated_at: 1000,
    is_favorite: false,
    password_history: [],
    custom_fields: [],
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders export mode with PIN and QR code', async () => {
    render(<QrTransferModal mode="export" entry={mockEntry} onClose={() => {}} />);
    expect(screen.getByText(/Chia sẻ mã QR mã hóa/i)).toBeInTheDocument();
    expect(screen.getByText(/Mã PIN một lần:/i)).toBeInTheDocument();
  });

  it('renders import mode with camera and upload options', () => {
    render(<QrTransferModal mode="import" onClose={() => {}} />);
    expect(screen.getByText(/Quét mã QR để nhận/i)).toBeInTheDocument();
    expect(screen.getByText(/Mở Camera để quét/i)).toBeInTheDocument();
    expect(screen.getByText(/Chọn ảnh QR từ thiết bị/i)).toBeInTheDocument();
  });

  it('calls onClose when close button is clicked', () => {
    const handleClose = vi.fn();
    render(<QrTransferModal mode="import" onClose={handleClose} />);
    const closeBtn = screen.getByRole('button', { name: '' });
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalled();
  });

  it('generates a 12-digit PIN and rejects random bytes that would bias the digits', () => {
    const bytes = [255, 0, 9, 10, 250, 249, 1, 2, 3, 4, 5, 6, 7, 8];
    vi.spyOn(window.crypto, 'getRandomValues').mockImplementation((arr) => {
      (arr as Uint8Array)[0] = bytes.shift()!;
      return arr;
    });
    expect(generateSecurePin()).toBe('090912345678');
  });

  it.each([
    ['the 12-digit PIN as the sender displays it', '123456789012', '1234 5678 9012'],
    ['a 4-digit PIN from an older version', '1234', '1234'],
  ])('imports an entry with %s', async (_name, pin, typed) => {
    // jsdom cannot decode images, so only the pixel-reading layer is faked.
    vi.stubGlobal('Image', class {
      width = 1;
      height = 1;
      onload?: () => void;
      set src(_: string) {
        this.onload?.();
      }
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    } as any);
    vi.mocked(jsQR).mockReturnValue({ data: await encryptEntryPayload(mockEntry, pin) } as any);
    const onImportEntry = vi.fn().mockResolvedValue(undefined);
    render(<QrTransferModal mode="import" onClose={() => {}} onImportEntry={onImportEntry} />);

    await userEvent.upload(
      screen.getByLabelText(/Chọn ảnh QR từ thiết bị/),
      new File(['x'], 'qr.png', { type: 'image/png' }),
    );
    await userEvent.type(await screen.findByRole('textbox'), typed);
    await userEvent.click(screen.getByRole('button', { name: /Giải mã/ }));

    await waitFor(() =>
      expect(onImportEntry).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Test Entry', password: 'password123' }),
      ),
    );
  });

  it('turns the camera off when video playback fails after permission is granted', async () => {
    const stop = vi.fn();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValueOnce(new Error('blocked'));
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) },
    });
    render(<QrTransferModal mode="import" onClose={() => {}} />);

    fireEvent.click(screen.getByText(/Mở Camera để quét/i));

    expect(await screen.findByText(/Không thể mở camera/i)).toBeInTheDocument();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('turns the camera off when the modal closes before permission is granted', async () => {
    let grantCamera: (stream: unknown) => void = () => {};
    const stop = vi.fn();
    vi.stubGlobal('navigator', {
      ...navigator,
      mediaDevices: { getUserMedia: () => new Promise((resolve) => (grantCamera = resolve)) },
    });
    const { unmount } = render(<QrTransferModal mode="import" onClose={() => {}} />);
    fireEvent.click(screen.getByText(/Mở Camera để quét/i));

    unmount();
    await act(async () => grantCamera({ getTracks: () => [{ stop }] }));

    expect(stop).toHaveBeenCalledTimes(1);
  });
});

