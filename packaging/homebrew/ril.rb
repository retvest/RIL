class Ril < Formula
  desc "Seatbelt for AI coding agents: checks every tool call against plain-English laws"
  homepage "https://github.com/retvest/RIL"
  version "0.4.2"
  license :cannot_represent

  on_macos do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-apple-darwin.tar.gz"
      sha256 "9b38679178f357243a9769b729c6afe6dabdd3cb248f9d940fab4f31bdc6f393"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-unknown-linux-gnu.tar.gz"
      sha256 "066a50f2b27f0c4c19fb8f8fbf41715727542b9bbfdfd9595ebba02fa75ee423"
    end
    on_intel do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-x86_64-unknown-linux-gnu.tar.gz"
      sha256 "6236eb718f074114adb8521e899d035be0b8009c4da457d7dd211738a877057b"
    end
  end

  def install
    bin.install "ril"
  end

  def caveats
    <<~EOS
      Turn the seatbelt on in a project:
        cd your-project && ril seatbelt install --agent claude-code
    EOS
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/ril --version")
  end
end
