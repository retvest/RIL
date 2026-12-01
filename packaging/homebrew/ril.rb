class Ril < Formula
  desc "Seatbelt for AI coding agents: checks every tool call against plain-English laws"
  homepage "https://github.com/retvest/RIL"
  version "0.5.0"
  license :cannot_represent

  on_macos do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-apple-darwin.tar.gz"
      sha256 "78dfbd8c34c86c2d5317deabc5fb6b0766e549bb61c62735d4280697bef38ca7"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-unknown-linux-gnu.tar.gz"
      sha256 "fbaa5ba5a148d6e8c469ba1f302b0974c7049e2ef6aab962fd40f6378961a3bc"
    end
    on_intel do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-x86_64-unknown-linux-gnu.tar.gz"
      sha256 "657a02cccb866f1542bdc8c7af2f7dca8c131bdc523437c358f2c7a5e0b70f74"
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
